import { agentServiceSchema, type AgentService } from "@devpack/contracts";
import { z } from "zod";
import { CheckoutError } from "./checkout";

/**
 * Fixed-price services that agents may sell, set by the operator in `AGENT_SERVICES` as a JSON
 * array of `{ store, id, name, description, amount }` with the amount in USDC base units. The
 * price lives on the server, so an agent can name a service but never choose what it costs.
 */
export function agentServices(storeSlug: string, raw = process.env.AGENT_SERVICES): AgentService[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new CheckoutError(503, "Agent services are not configured correctly."); }
  const services = z.array(agentServiceSchema).safeParse(parsed);
  if (!services.success) throw new CheckoutError(503, "Agent services are not configured correctly.");
  return services.data.filter((service) => service.store === storeSlug);
}
