const EMBED_URL = "https://ai.gateway.lovable.dev/v1/embeddings";
export const EMBED_MODEL = "google/gemini-embedding-2";
export const EMBED_DIMS = 768;

/** Embed a batch of texts. Throws with the gateway status/body on failure. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY is not configured");
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 64) {
    const chunk = texts.slice(i, i + 64).map((t) => t.slice(0, 2000));
    const res = await fetch(EMBED_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify({ model: EMBED_MODEL, input: chunk, dimensions: EMBED_DIMS }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error(`Embedding request failed [${res.status}]: ${body}`);
      throw new Error(`Embedding request failed [${res.status}]: ${body}`);
    }
    const json = (await res.json()) as { data: { embedding: number[] }[] };
    for (const d of json.data) out.push(d.embedding);
  }
  return out;
}
