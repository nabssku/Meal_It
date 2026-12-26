import "server-only";

/**
 * BorderPay payment gateway helper (server only).
 * Docs: https://borderpay.id/llms-full.txt
 *
 * API key hanya dipakai di server. Mode ditentukan oleh prefix key:
 * bp_test_ = sandbox, bp_live_ = produksi.
 */

const BORDERPAY_API = "https://borderpay.id/api/v1";

function getApiKey(): string {
  const key = process.env.BORDERPAY_API_KEY;
  if (!key) {
    throw new Error(
      "[BorderPay] BORDERPAY_API_KEY belum diatur. Periksa environment variable dan restart server."
    );
  }
  return key;
}

/** Simulasi bayar hanya untuk development atau API key sandbox. */
export function isSimulationAllowed() {
  return (
    process.env.NODE_ENV !== "production" ||
    !!process.env.BORDERPAY_API_KEY?.startsWith("bp_test_")
  );
}

export type BorderPayMethod = "qris" | "va" | "ewallet";

export interface CreatePaymentInput {
  amount: number;
  referenceId: string;
  method?: BorderPayMethod;
  bankCode?: string;
  customerPhone?: string;
  returnUrl?: string;
}

export interface BorderPayPayment {
  reference_id: string;
  status: "pending" | "paid" | "expired" | "failed";
  amount: number;
  customer_pays?: number;
  merchant_receives?: number;
  fee?: number;
  fee_borne_by?: string;
  pay_url?: string;
  return_url?: string;
  qr_string?: string | null;
  va_number?: string | null;
  va_bank?: string | null;
  checkout_url?: string | null;
  expires_at?: string;
  method?: string;
  order_amount?: number;
  paid_at?: string;
  reused?: boolean;
}

/**
 * Membuat satu transaksi pembayaran. Respons berisi instruksi bayar
 * (qr_string untuk QRIS, va_number untuk VA, checkout_url untuk e-wallet)
 * dan `pay_url` — halaman checkout siap pakai.
 */
export async function createPayment(
  input: CreatePaymentInput
): Promise<BorderPayPayment> {
  const res = await fetch(`${BORDERPAY_API}/payments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: input.amount,
      reference_id: input.referenceId,
      ...(input.method ? { method: input.method } : {}),
      ...(input.bankCode ? { bank_code: input.bankCode } : {}),
      ...(input.customerPhone ? { customer_phone: input.customerPhone } : {}),
      ...(input.returnUrl ? { return_url: input.returnUrl } : {}),
    }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (data && (data.message || data.error)) || `BorderPay error ${res.status}`;
    throw new Error(typeof message === "string" ? message : "Gagal membuat pembayaran BorderPay.");
  }
  return data as BorderPayPayment;
}

/**
 * Cek status terkini sebuah transaksi. Ini sumber kebenaran di server —
 * jangan mengandalkan redirect di browser.
 */
export async function getPayment(
  referenceId: string
): Promise<BorderPayPayment | null> {
  try {
    const res = await fetch(
      `${BORDERPAY_API}/payments/${encodeURIComponent(referenceId)}`,
      {
        headers: { Authorization: `Bearer ${getApiKey()}` },
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as BorderPayPayment | null;
  } catch {
    return null;
  }
}

/** Batalkan transaksi yang masih `pending`. */
export async function cancelPayment(referenceId: string): Promise<boolean> {
  const res = await fetch(
    `${BORDERPAY_API}/payments/${encodeURIComponent(referenceId)}/cancel`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${getApiKey()}` },
      cache: "no-store",
    }
  );
  return res.ok;
}

/** Tandai lunas di mode test (tanpa uang nyata). */
export async function simulatePayment(referenceId: string): Promise<boolean> {
  const res = await fetch(
    `${BORDERPAY_API}/payments/${encodeURIComponent(referenceId)}/simulate`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${getApiKey()}` },
      cache: "no-store",
    }
  );
  return res.ok;
}

/** reference_id hanya boleh huruf, angka, titik, minus, garis bawah, maks 64. */
export function makeReferenceId(prefix: string, id: string): string {
  const safeId = id.replace(/[^A-Za-z0-9._-]/g, "");
  const rand = Date.now().toString(36);
  const raw = `${prefix}_${safeId}_${rand}`;
  return raw.length > 64 ? raw.slice(0, 64) : raw;
}
