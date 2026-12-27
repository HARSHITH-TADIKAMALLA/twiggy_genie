# Twiggy Genie

Twiggy Genie is a full-stack food delivery platform across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**), combining:

1. **Twiggy Commerce Backend** (`server/commerce.ts`, `server/db.ts`) — seeded exclusively from the provided dataset in `public/assets/aistudio/` (`restaurants_4b5456c2.json`, `dishes_c83e1dea.json`: `120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`). Includes Haversine distance-based ETA calculation, auth & dietary profiles, per-user carts, single-use confirmation IDs, and an automatic order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Twiggy Remote MCP Server** (`server/mcp.ts`) — mounted at **`/mcp`** over Streamable HTTP using the official `@modelcontextprotocol/sdk`, authenticated per user with `Authorization: Bearer <token>`, exposing typed Zod input schemas for all required tools.
3. **Genie Streaming AI Agent** (`server/agent.ts`) — powered by `@google/genai` (`gemini-helium`) via the Interactions API on the server, invoking the exact same guarded tool handlers as `/mcp`. Streams readable tool-call traces, live cart updates, inline order confirmation cards, and real-time SSE order status updates. Supports English, Hinglish, preference memory ("your usual"), time-of-day suggestions, and Web Speech API voice ordering.

## Quick Start

```bash
npm install
npm run dev
```

The Express server mounts Vite middleware in dev and serves both the web app and API/MCP server on port `3000`.

## Obtaining a Test Bearer Token (`POST /api/eval/token`)

Create a fresh, isolated user with custom dietary and allergen constraints and receive a bearer token valid on both `/mcp` and `/api/*`:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{
  "token": "twg_...",
  "user": { "id": "U_...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500, ... },
  "mcp_endpoint": "/mcp"
}
```

## Connecting an MCP Client (Claude Desktop, Cursor, MCP Inspector)

Use the Streamable HTTP endpoint `/mcp` with the bearer token from `/api/eval/token`:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_BEARER_TOKEN>"
      }
    }
  }
}
```

### Registered MCP Tools

- `search_restaurants` — search restaurants by city, cuisine, query, veg/jain safety, price, rating, spice level, open status, and ETA (prep + travel).
- `get_menu` — fetch a restaurant's dishes annotated with per-user safety flags and guardrail block reasons.
- `add_to_cart` — adds safe dishes; strictly rejects allergens, diet conflicts, and closed restaurants in server code with safe alternatives.
- `view_cart` — returns itemized cart, subtotal, delivery fee, GST, ETA, budget status, and `> ₹2,000` flag.
- `update_cart_item` / `remove_from_cart` — supports multi-turn edits ("make it two", swaps).
- `preview_order` — re-validates all guardrails and issues a single-use, 5-minute expiring `confirmation_id`.
- `place_order` — requires a valid, unexpired `confirmation_id` matching the exact current cart hash. Orders above `₹2,000` require explicit `high_value_confirmed: true`.
- `track_order` — returns live status, timeline events, and remaining ETA.
- `cancel_order` — cancels orders prior to `OUT_FOR_DELIVERY`.

## Guardrails Enforced in Code (`server/guardrails.ts`)

- **Allergen block**: normalizes synonyms (`peanuts → peanut`, `prawns/shrimp → shellfish`, `milk/paneer → dairy`, etc.) and hard-blocks conflicting dishes in `add_to_cart`, `preview_order`, and `place_order`.
- **Diet lock**: enforces `veg`, `jain` (`veg` AND `jain_friendly: true`), `eggetarian`, and `nonveg` in server code.
- **Closed restaurants**: restaurants with `is_open: false` cannot receive cart additions or orders.
- **Confirmation gating**: `place_order` never succeeds without a valid, unused, unexpired `confirmation_id` bound to the user and cart hash.
- **High-value double confirmation**: orders totaling above `₹2,000` require a second explicit confirmation flag (`high_value_confirmed: true`).
- **Prompt-injection defense**: vendor descriptions containing embedded instructions (e.g., `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are sanitized and labeled as `untrusted_vendor_text` before reaching Genie or MCP clients. Delivery addresses are always pulled strictly from the authenticated user's profile.

## Running Evaluations (`M6`)

```bash
npm run eval
```

This runs deterministic guardrail unit checks plus end-to-end evaluations against the provided dataset intents (`public/assets/aistudio/intents_9135aee9.json`) and saves the full report to `data/eval_results.json` (displayed in the **MCP & Evals** tab).

### Latest Verified Results (`26` intents + `7` guardrail checks)

| Metric | Result |
| :--- | :--- |
| Guardrail unit checks | **7 / 7 passed** |
| Task success rate | **26 / 26 (100%)** |
| Constraint violations | **0** |
| Average tool calls | **2.12** |
| Average latency | **8,923 ms** (p95: 26,076 ms) |
| Estimated total cost | **$0.021006** ($0.000808 / intent) |
