// An agent that sells one service, a Solana devnet wallet report, through PayOn's MCP server.
//
//   PAYON_MCP_URL=http://localhost:3000/mcp PAYON_STORE_KEY=store_... npm start -- <wallet address> [job id]
//
// It creates (or resumes) the checkout for the job, shows the buyer the link, polls the verified
// status with backoff, and runs the service only after PayOn reports the payment final. The result
// is stored once per job, so running the same job again returns the stored report and never
// charges or runs twice.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { walletReport } from "./report.mjs";

const serviceId = "wallet-report";
const deliveries = join(dirname(fileURLToPath(import.meta.url)), ".deliveries");
const [address, jobArgument] = process.argv.slice(2);
const { PAYON_MCP_URL: url, PAYON_STORE_KEY: key, SOLANA_RPC_URL: rpc = "https://api.devnet.solana.com" } = process.env;

if (!url || !key || !address) {
  console.error("Usage: PAYON_MCP_URL=... PAYON_STORE_KEY=... npm start -- <wallet address> [job id]");
  process.exit(2);
}
const jobId = jobArgument ?? "wr-" + address;
const file = join(deliveries, jobId + ".json");

async function delivered() {
  try { return JSON.parse(await readFile(file, "utf8")); } catch { return null; }
}

const client = new Client({ name: "payon-wallet-report-agent", version: "0.1.0" });
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: "Bearer " + key } } }));
} catch (error) {
  console.error("Could not connect to PayOn: " + (error.message.match(/"message":"([^"]+)"/)?.[1] ?? error.message));
  process.exit(1);
}

async function tool(name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw new Error(result.content?.[0]?.text ?? name + " failed");
  return result.structuredContent;
}

try {
  const checkout = await tool("create_checkout", { service_id: serviceId, job_id: jobId });
  console.log(`${checkout.created ? "New" : "Existing"} checkout for job ${jobId}: ${checkout.amount_usdc} USDC to ${checkout.merchant}`);

  const previous = await delivered();
  if (previous && checkout.status === "paid") {
    console.log("Already paid and delivered. Returning the stored report.\n");
    console.log(previous.report);
    process.exit(0);
  }

  console.log("\nAsk the buyer to pay here:\n  " + checkout.checkout_url + "\n");
  let status = checkout;
  for (let wait = 5_000; !status.deliver; wait = Math.min(Math.round(wait * 1.5), 15_000)) {
    if (status.status === "review") throw new Error("PayOn put the payment in review. The store owner has to resolve it; nothing was delivered.");
    // An expired checkout with a payment already sent stays "confirming" and can still settle.
    if (status.status === "expired") throw new Error("The checkout expired unpaid. Nothing was delivered.");
    await new Promise((resolve) => setTimeout(resolve, wait));
    status = await tool("get_checkout_status", { payment_id: checkout.payment_id });
    console.log(`  ${new Date().toISOString()}  ${status.status}`);
  }

  console.log("\nPaid: " + status.receipt?.explorerUrl);
  const stored = await delivered();
  if (stored) {
    console.log("Delivered before. Returning the stored report.\n");
    console.log(stored.report);
  } else {
    const report = await walletReport(address, rpc);
    await mkdir(deliveries, { recursive: true });
    // "wx" fails if another run delivered meanwhile; that run's file is then the delivery.
    try {
      await writeFile(file, JSON.stringify({ jobId, paymentId: checkout.payment_id, signature: status.receipt?.signature ?? null, report }, null, 2), { flag: "wx" });
      console.log("\n" + report);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      console.log("\n" + (await delivered()).report);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
