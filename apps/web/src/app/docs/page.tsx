import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { DevnetChip, SolanaMark, TokenIcon } from "@/components/brand";

export const metadata: Metadata = { title: "Docs · PayOn", description: "Take PayOn checkouts from a store server or an AI agent." };
// Examples carry this deployment's own origin.
export const dynamic = "force-dynamic";

const toc = [
  ["start", "How a checkout works"],
  ["sdk", "Checkout SDK"],
  ["api", "HTTP API"],
  ["statuses", "Statuses"],
  ["agents", "AI agents (MCP)"],
  ["agent-tools", "Agent tools"],
  ["agent-runner", "Deliver once"],
  ["testing", "Testing on devnet"],
] as const;

function Code({ children, label }: { children: string; label?: string }) {
  return <figure className="doc-code">
    {label && <figcaption>{label}</figcaption>}
    <pre className="code"><code>{children.trim()}</code></pre>
  </figure>;
}

export default function Docs() {
  const origin = (process.env.APP_ORIGIN ?? "https://your-payon-origin").replace(/\/$/, "");
  return <>
    <header className="sitebar">
      <Link href="/business" className="wordmark">PayOn</Link>
      <span className="sitebar__end"><Link href="/dashboard" className="text-link">Dashboard</Link><DevnetChip /><ThemeToggle /></span>
    </header>
    <div className="docs">
      <nav className="docs-toc" aria-label="On this page">
        <p className="label">Docs</p>
        <ol>{toc.map(([id, title]) => <li key={id}><a href={"#" + id}>{title}</a></li>)}</ol>
      </nav>
      <main className="docs-body">
        <header className="docs-head">
          <p className="overline">Developers</p>
          <h1>Take PayOn checkouts from your server or your agent</h1>
          <p className="docs-lead">A store server uses the checkout SDK. An AI agent that sells a service uses the MCP server. Both create the same hosted checkout, and both wait for the same verified status before they ship anything.</p>
        </header>

        <section id="start">
          <h2>How a checkout works</h2>
          <ol className="steps">
            <li><span>Your server creates a checkout for an exact USDC amount and gets back a hosted checkout link.</span></li>
            <li><span>The buyer opens the link and pays with Pollar (email sign-in, no wallet app) or from any Solana wallet through a Solana Pay QR.</span></li>
            <li><span>PayOn finds the transfer on Solana and waits for it to be finalized. It checks the recipient, the USDC mint and the exact amount, and records the transfer against one checkout only.</span></li>
            <li><span>Your server reads the status and fulfils the order once, when it reads <code>paid</code>.</span></li>
          </ol>
          <p>A redirect back from the checkout page only tells you the buyer navigated. It is never proof of payment. Checkouts are open for 15 minutes and can be up to 1,000 USDC. This deployment runs on Solana devnet.</p>
        </section>

        <section id="sdk">
          <h2 className="with-mark"><img className="brand-mark" src="/brand/typescript.svg" width={26} height={26} alt="" />Checkout SDK</h2>
          <p>The SDK is a small server-side client for the HTTP API. It refuses to run in a browser, so the store key never reaches a buyer. Create your store in the <Link className="text-link" href="/dashboard">dashboard</Link>; the store key is shown once.</p>
          <p className="hint">The package is <code>@devpack/checkout-sdk</code> in the PayOn workspace and is not on npm yet. Outside the workspace, call the HTTP API below directly.</p>
          <Code label="checkout.ts (store server)">{`
import { MerchantCheckout } from "@devpack/checkout-sdk";

const payon = new MerchantCheckout("${origin}", process.env.PAYON_STORE_KEY!);

// 12.50 USDC is "12500000": USDC has six decimals and amounts are integer strings.
const { payment, checkoutUrl } = await payon.createPayment({
  amount: "12500000",
  orderReference: "shop-order-104",
  idempotencyKey: "shop-order-104:create",
});

// Send the buyer to checkoutUrl, then read the status from your server.
const status = await payon.getPayment(payment.id);
if (status.status === "paid") await fulfilOnce("shop-order-104", status.signature);
`}</Code>
          <ul className="doc-list">
            <li><b>Idempotency key.</b> Use a stable key per order. Creating again with the same key and the same details returns the same checkout; the same key with a different amount or reference is refused with 409.</li>
            <li><b>Origin.</b> Use HTTPS. Plain HTTP is accepted only for <code>localhost</code> while developing.</li>
            <li><b>Errors.</b> Failed requests throw an <code>Error</code> carrying PayOn&apos;s message. Responses are validated against the shared schemas, so an unexpected shape throws too.</li>
          </ul>
        </section>

        <section id="api">
          <h2>HTTP API</h2>
          <p>Send the store key in <code>X-Store-Key</code>. Amounts are strings of USDC base units.</p>
          <Code label="Create a checkout">{`
curl -X POST ${origin}/api/v1/payments \\
  -H "X-Store-Key: $PAYON_STORE_KEY" \\
  -H "Idempotency-Key: shop-order-104:create" \\
  -H "Content-Type: application/json" \\
  -d '{"amount":"12500000","orderReference":"shop-order-104"}'
`}</Code>
          <Code label="Response">{`
{
  "payment": {
    "id": "7de33c66-5861-4581-8669-385a4c7c4a86",
    "merchantName": "Field Supply",
    "channel": "online",
    "amount": "12500000",
    "expiresAt": "2026-11-28T12:15:00.000Z",
    "status": "open",
    "signature": null
  },
  "checkoutUrl": "${origin}/pay/7de33c66-5861-4581-8669-385a4c7c4a86?t=…"
}
`}</Code>
          <Code label="Read a checkout">{`
curl ${origin}/api/v1/payments/7de33c66-5861-4581-8669-385a4c7c4a86 \\
  -H "X-Store-Key: $PAYON_STORE_KEY"
`}</Code>
          <div className="doc-table" role="region" aria-label="Error responses" tabIndex={0}>
            <table>
              <thead><tr><th>Status</th><th>Meaning</th></tr></thead>
              <tbody>
                <tr><td>400</td><td>The amount, order reference or idempotency key is invalid. Keys are 10 to 128 letters, digits or <code>_ . : -</code>.</td></tr>
                <tr><td>401</td><td>The store key is missing or wrong.</td></tr>
                <tr><td>404</td><td>No checkout with that ID belongs to this store.</td></tr>
                <tr><td>409</td><td>The idempotency key already belongs to a different checkout.</td></tr>
                <tr><td>413 / 415</td><td>The body is over 4 KB, or it is not JSON.</td></tr>
                <tr><td>503</td><td>A dependency is unavailable. Retry with the same idempotency key.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="statuses">
          <h2>Statuses</h2>
          <div className="doc-table" role="region" aria-label="Checkout statuses" tabIndex={0}>
            <table>
              <thead><tr><th>Status</th><th>Meaning</th><th>What to do</th></tr></thead>
              <tbody>
                <tr><td><code>open</code></td><td>Waiting for the buyer.</td><td>Keep the order pending.</td></tr>
                <tr><td><code>confirming</code></td><td>A payment attempt has started: the buyer opened a wallet request or approved in Pollar.</td><td>Keep polling.</td></tr>
                <tr><td><code>paid</code></td><td>A finalized transfer for the exact amount reached the store. <code>signature</code> is the Solana transaction.</td><td>Fulfil the order once.</td></tr>
                <tr><td><code>expired</code></td><td>Fifteen minutes passed with no payment.</td><td>Create a new checkout with a new key if the buyer still wants to pay.</td></tr>
                <tr><td><code>review</code></td><td>Funds arrived that do not match exactly, such as a wrong amount or two payments.</td><td>Do not ship automatically. It is listed under Review in the dashboard for the store owner to resolve.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="agents">
          <h2 className="with-mark"><img className="brand-mark brand-ink" src="/brand/mcp.svg" width={24} height={26} alt="" />AI agents (MCP)</h2>
          <p>An agent that sells a service can charge for each job through PayOn&apos;s MCP server. The agent creates a checkout for a job and sends the buyer the link. The buyer pays, and the agent delivers only after PayOn reports a verified payment. The agent never holds a wallet key and never sets the price.</p>
          <ul className="doc-list">
            <li><b>Endpoint.</b> <code>{origin}/mcp</code>, Streamable HTTP. Each request is one JSON-RPC message with one JSON reply, and there are no sessions. Protocol versions 2025-11-25, 2025-06-18 and 2025-03-26.</li>
            <li><b>Credential.</b> The store key as <code>Authorization: Bearer store_…</code>. It can only create checkouts for the store&apos;s configured services and read the agent checkouts of that store. Replace the key to revoke it.</li>
            <li><b>Prices.</b> The operator lists each store&apos;s services and fixed USDC prices on the server (<code>AGENT_SERVICES</code>). The agent chooses a service by ID.</li>
          </ul>
          <p className="with-mark hint"><img className="brand-mark" src="/brand/claude.svg" width={18} height={18} alt="" />Connect it from Claude Code, or any MCP client:</p>
          <Code label="Claude Code">{`
claude mcp add --transport http payon ${origin}/mcp \\
  --header "Authorization: Bearer $PAYON_STORE_KEY"
`}</Code>
          <Code label="Other MCP clients (JSON configuration)">{`
{
  "mcpServers": {
    "payon": {
      "type": "http",
      "url": "${origin}/mcp",
      "headers": { "Authorization": "Bearer store_…" }
    }
  }
}
`}</Code>
        </section>

        <section id="agent-tools">
          <h2>Agent tools</h2>
          <div className="doc-table" role="region" aria-label="MCP tools" tabIndex={0}>
            <table>
              <thead><tr><th>Tool</th><th>Arguments</th><th>Returns</th></tr></thead>
              <tbody>
                <tr><td><code>create_checkout</code></td><td><code>service_id</code>, and <code>job_id</code>: your stable ID for the job, up to 48 letters, digits, <code>. _ -</code></td><td><code>payment_id</code>, <code>checkout_url</code>, the amount, expiry, status and <code>created</code>. The same job ID always returns the same checkout at its original price.</td></tr>
                <tr><td><code>get_checkout_status</code></td><td><code>payment_id</code></td><td>The status, <code>deliver</code> (true only when paid) and, once paid, <code>receipt</code> with the transaction signature, payer, slot and explorer link.</td></tr>
              </tbody>
            </table>
          </div>
          <p>Each status read also runs one on-chain check for an unfinished payment, at most once every three seconds per checkout. The status moves to paid even if the buyer closed the page. Poll every 5 to 15 seconds and stop after the checkout expires, unless the status is <code>confirming</code>: a payment that was already sent can still finalize.</p>
          <Code label="Raw call">{`
curl -X POST ${origin}/mcp \\
  -H "Authorization: Bearer $PAYON_STORE_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"create_checkout",
                 "arguments":{"service_id":"wallet-report","job_id":"job-42"}}}'
`}</Code>
          <p>Errors the agent can act on, such as an unknown service, a malformed job ID or a checkout from another store, come back as tool results with <code>isError: true</code> and a plain message. A missing or wrong key returns HTTP 401.</p>
        </section>

        <section id="agent-runner">
          <h2>Deliver once</h2>
          <p>Delivery is the agent&apos;s side of the contract. Key the work by the same job ID, save the output once, and return the saved output on every retry.</p>
          <Code label="Service runner pattern">{`
const checkout = await mcp.callTool("create_checkout", { service_id: "wallet-report", job_id: job.id });
await tellBuyer(job.buyer, checkout.structuredContent.checkout_url);

for (let wait = 5_000; ; wait = Math.min(wait * 1.5, 15_000)) {
  const { structuredContent: status } = await mcp.callTool("get_checkout_status", {
    payment_id: checkout.structuredContent.payment_id,
  });
  if (status.deliver) break;                        // finalized, exact, recorded once
  if (status.status === "review") return holdForOwner(job);
  if (status.status === "expired") return closeUnpaid(job);
  await sleep(wait);
}

// Store the result under job.id the first time; later calls return the stored copy.
return deliveries.getOrCreate(job.id, () => runService(job));
`}</Code>
        </section>

        <section id="testing">
          <h2 className="with-mark"><SolanaMark size={24} />Testing on devnet</h2>
          <ul className="doc-list">
            <li><span className="with-mark"><TokenIcon asset="USDC" size={16} />Get devnet USDC from</span> <a className="text-link" href="https://faucet.circle.com" rel="noreferrer">faucet.circle.com</a> (choose Solana devnet) and SOL for fees from <a className="text-link" href="https://faucet.solana.com" rel="noreferrer">faucet.solana.com</a>.</li>
            <li>Set the wallet to devnet before paying. The checkout asks for the devnet USDC mint <code>4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU</code>.</li>
            <li>Every paid checkout links to its transaction on Solana Explorer, so you can compare the receipt with the chain.</li>
          </ul>
        </section>
      </main>
    </div>
  </>;
}
