# ADR-013: Embeddings stored in Firestore, similarity on the client

Status: Accepted · 29 Nov 2026

## Context
The Assistant and "Related" need semantic search. A vector database (paid tier, or another service)
contradicts the $0 single-owner constraint. At personal scale (≤ 10k items) brute force is cheap.

## Decision
- **Embedding model.** Default `gemini-embedding-001` (free tier), using `outputDimensionality: 256`.
  Vectors are L2-normalised and rounded to 4 decimals (about 2–3 KB per item). OpenAI-compatible
  `/embeddings` also works.
- **Storage.** `users/{uid}/embeddings/{itemId}` = `{ vector, model, sourceHash, updatedAt }`. The
  server writes it; the owner reads it under the rules.
- **When items are embedded:**
  - after Smart capture
  - in batches of 20 by the open app (`EmbedQueue`)
  - only when the hash of the item's text changed
- **Privacy.** Areas with AI off are never embedded, and any stored vector for them is deleted.
  Accounts are never embedded.
- **Search.** The client syncs vectors through the existing delta store and computes cosine top-k
  locally. A query costs one embed request (`/api/ai/embed-query`, cached per session).
- **Hybrid retrieval.** Reciprocal-rank fusion of MiniSearch and semantic results; the top 12 go to
  `/api/ai/chat`.

## Consequences
- The first full sync reads one document per item, once (it is cached in IndexedDB afterwards).
- Changing the embedding model re-embeds lazily (the hash covers text, not model; a manual re-run
  may be needed).
- Hubs without a Gemini key keep keyword-only retrieval.
