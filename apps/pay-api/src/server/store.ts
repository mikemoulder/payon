import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** The one transaction allowed to be in flight for a bill. */
export type Submission = { billId: string; signature: string; lastValidBlockHeight: number };

export interface SubmissionStore {
  /** Claims the bill. Returns the submission now holding it, which is someone else's when the claim lost. */
  claim(next: Submission): Promise<Submission>;
  /** Hands the bill over, only if `previous` still holds it. */
  replace(previous: Submission, next: Submission): Promise<boolean>;
  find(billId: string): Promise<Submission | null>;
}

export class MemoryStore implements SubmissionStore {
  private readonly rows = new Map<string, Submission>();
  async claim(next: Submission) {
    const held = this.rows.get(next.billId);
    if (held) return held;
    this.rows.set(next.billId, next);
    return next;
  }
  async replace(previous: Submission, next: Submission) {
    if (this.rows.get(previous.billId)?.signature !== previous.signature) return false;
    this.rows.set(next.billId, next);
    return true;
  }
  async find(billId: string) { return this.rows.get(billId) ?? null; }
}

type Row = { bill_id: string; signature: string; last_valid_block_height: number };
const fromRow = (row: Row): Submission => ({ billId: row.bill_id, signature: row.signature, lastValidBlockHeight: Number(row.last_valid_block_height) });
const toRow = (s: Submission): Row => ({ bill_id: s.billId, signature: s.signature, last_valid_block_height: s.lastValidBlockHeight });

export class SupabaseStore implements SubmissionStore {
  constructor(private readonly db: SupabaseClient) {}
  private table() { return this.db.from("pay_submissions"); }
  async claim(next: Submission) {
    const { error } = await this.table().insert(toRow(next));
    if (!error) return next;
    // 23505: the primary key is taken, so another payment holds this bill.
    if (error.code !== "23505") throw new Error("Could not claim the bill");
    const held = await this.find(next.billId);
    if (!held) throw new Error("Could not read the bill's claim");
    return held;
  }
  async replace(previous: Submission, next: Submission) {
    const { data, error } = await this.table().update(toRow(next)).eq("bill_id", previous.billId).eq("signature", previous.signature).select("bill_id");
    if (error) throw new Error("Could not replace the bill's claim");
    return data.length === 1;
  }
  async find(billId: string) {
    const { data, error } = await this.table().select("bill_id, signature, last_valid_block_height").eq("bill_id", billId).maybeSingle<Row>();
    if (error) throw new Error("Could not read the bill's claim");
    return data ? fromRow(data) : null;
  }
}

let store: SubmissionStore | undefined;
export function submissions(): SubmissionStore {
  if (store) return store;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (url && key) return (store = new SupabaseStore(createClient(url, key, { auth: { persistSession: false } })));
  // Memory is not shared between server instances, so production refuses to run on it.
  if (process.env.VERCEL) throw new Error("The submission store is not configured");
  return (store = new MemoryStore());
}
