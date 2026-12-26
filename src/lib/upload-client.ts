import { validateFileMeta, type UploadCategory } from "@/lib/validations/upload";

/**
 * Upload gambar dari browser. `previousUrl` adalah gambar yang digantikan di form;
 * server menghapusnya hanya bila belum dipakai data tersimpan.
 */
export async function uploadImage(
  file: File,
  category: UploadCategory,
  previousUrl?: string | null
): Promise<string> {
  const check = validateFileMeta(file);
  if (!check.ok) throw new Error(check.issue.message);

  const body = new FormData();
  body.append("file", file);
  body.append("category", category);
  const res = await fetch("/api/upload", { method: "POST", body });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.url) throw new Error(data?.error || "Gagal mengunggah gambar.");

  if (previousUrl) {
    void fetch("/api/upload", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: previousUrl }),
    }).catch(() => {});
  }
  return data.url;
}
