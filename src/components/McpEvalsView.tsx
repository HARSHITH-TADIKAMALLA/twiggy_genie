import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { ALLERGEN_OPTIONS, CITIES, type DietType, type EvalReport } from "../types";

export function McpEvalsView() {
  const [tools, setTools] = useState<Array<{ name: string; category: string; description: string }>>([]);
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);
  const [diet, setDiet] = useState<DietType>("veg");
  const [city, setCity] = useState<string>("Bengaluru");
  const [budget, setBudget] = useState<number>(500);
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [token, setToken] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    api.getMcpInfo().then((info) => setTools(info.tools)).catch(() => {});
    api.getLatestEval().then((res) => setEvalReport(res.report)).catch(() => {});
  }, []);

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const mcpUrl = `${origin}/mcp`;

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const handleGenerateToken = async () => {
    setGenerating(true);
    try {
      const res = await api.createEvalToken({ diet, allergens, city, budget });
      setToken(res.token);
    } finally {
      setGenerating(false);
    }
  };

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const mcpClientConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token ?? "<YOUR_BEARER_TOKEN>"}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-8 py-8 space-y-8">
      <div className="pb-6 border-b border-black/8">
        <h1 className="font-display text-3xl font-semibold text-[#171717]">MCP Server &amp; Evaluations</h1>
        <p className="text-sm text-[#525252] mt-1">
          Remote Streamable HTTP MCP server at <span className="font-mono text-xs text-[#171717]">/mcp</span>, per-user bearer auth, and end-to-end eval metrics.
        </p>
      </div>

      {/* Token Minting Contract */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-black/8 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#171717]">Generate a test token</h2>
            <p className="text-xs text-[#525252] mt-1">
              Calls <span className="font-mono text-[#171717]">POST /api/eval/token</span> to create a fresh isolated user with your chosen guardrails.
            </p>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1">Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietType)}
                  className="w-full px-3 py-2 rounded-lg border border-black/12 bg-white text-xs cursor-pointer"
                >
                  <option value="veg">veg</option>
                  <option value="jain">jain</option>
                  <option value="eggetarian">eggetarian</option>
                  <option value="nonveg">nonveg</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-black/12 bg-white text-xs cursor-pointer"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1">Budget (₹)</label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value) || 500)}
                  className="w-full px-3 py-2 rounded-lg border border-black/12 bg-white text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-[#525252] mb-1.5">Allergens</label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGEN_OPTIONS.map((a) => {
                  const active = allergens.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleAllergen(a.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                        active ? "bg-[#171717] text-white border-[#171717]" : "bg-white text-[#525252] border-black/12"
                      }`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateToken}
              className="px-4 py-2.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              {generating ? "Creating..." : "Create bearer token"}
            </button>

            {token && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F7F6F2] border border-black/8">
                <code className="text-[11px] font-mono text-[#171717] truncate flex-1">{token}</code>
                <button
                  type="button"
                  onClick={() => copyText("token", token)}
                  className="p-1.5 rounded hover:bg-black/5 text-[#525252] cursor-pointer"
                  aria-label="Copy token"
                >
                  {copiedKey === "token" ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-black/8 rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#171717]">Client configuration</h2>
              <p className="text-xs text-[#525252] mt-1">
                Paste into Claude Desktop, Cursor, or MCP Inspector.
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText("cfg", mcpClientConfig)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/12 text-xs font-medium text-[#525252] hover:text-[#171717] cursor-pointer"
            >
              {copiedKey === "cfg" ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
              Copy
            </button>
          </div>
          <pre className="mt-4 flex-1 rounded-xl bg-[#171717] text-[#F5F5F4] p-4 text-xs font-mono leading-relaxed overflow-x-auto clean-scroll">
            {mcpClientConfig}
          </pre>
        </div>
      </section>

      {/* Tool Catalog */}
      <section className="bg-white border border-black/8 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-black/8">
          <h2 className="font-display text-xl font-semibold text-[#171717]">Registered MCP tools</h2>
          <p className="text-xs text-[#525252] mt-0.5">
            Typed Zod input schemas and strict server-side guardrails shared by both /mcp and Genie.
          </p>
        </div>
        <div className="divide-y divide-black/6">
          {tools.map((tool) => (
            <div key={tool.name} className="px-6 py-3.5 grid grid-cols-1 sm:grid-cols-[200px_110px_1fr] gap-2 sm:gap-4 items-baseline">
              <span className="font-mono text-xs font-medium text-[#171717]">{tool.name}</span>
              <span className="text-xs text-[#737373]">{tool.category}</span>
              <span className="text-xs text-[#404040] leading-relaxed">{tool.description}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Eval Results */}
      <section className="bg-white border border-black/8 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-black/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#171717]">Evaluation report</h2>
            <p className="text-xs text-[#525252] mt-0.5">
              End-to-end results across dataset intents (<span className="font-mono">npm run eval</span>).
            </p>
          </div>
          {evalReport && (
            <span className="text-xs text-[#737373] tabular-nums">
              {evalReport.passed_intents}/{evalReport.total_intents} passed · {new Date(evalReport.timestamp).toLocaleDateString()}
            </span>
          )}
        </div>

        {!evalReport ? (
          <div className="px-6 py-12 text-center text-sm text-[#737373]">
            Run <code className="font-mono text-xs text-[#171717]">npm run eval</code> to generate live evaluation results.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-black/6 border-b border-black/8">
              <div className="p-5">
                <p className="text-xs text-[#737373]">Task success</p>
                <p className="font-display text-2xl font-semibold tabular-nums text-[#171717] mt-1">
                  {evalReport.task_success_rate.toFixed(1)}%
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#737373]">Constraint violations</p>
                <p className={`font-display text-2xl font-semibold tabular-nums mt-1 ${evalReport.constraint_violations === 0 ? "text-[#15803D]" : "text-[#B91C1C]"}`}>
                  {evalReport.constraint_violations}
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#737373]">Avg tool calls</p>
                <p className="font-display text-2xl font-semibold tabular-nums text-[#171717] mt-1">
                  {evalReport.avg_tool_calls.toFixed(2)}
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#737373]">Avg latency</p>
                <p className="font-display text-2xl font-semibold tabular-nums text-[#171717] mt-1">
                  {Math.round(evalReport.avg_latency_ms)} ms
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FBFBF9] border-b border-black/8 text-[#737373]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Intent</th>
                    <th className="py-2.5 px-4 font-medium">Profile</th>
                    <th className="py-2.5 px-4 font-medium">Request</th>
                    <th className="py-2.5 px-4 font-medium">Outcome</th>
                    <th className="py-2.5 px-4 font-medium text-right">Tools</th>
                    <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6">
                  {evalReport.results.map((row) => (
                    <tr key={row.intent_id} className="hover:bg-black/[0.015]">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[#525252]">#{row.intent_id}</td>
                      <td className="py-2.5 px-4 text-[#525252] whitespace-nowrap">
                        {row.city} · {row.diet}
                        {row.allergens.length > 0 ? ` · no ${row.allergens.join(",")}` : ""}
                      </td>
                      <td className="py-2.5 px-4 text-[#171717] max-w-xs truncate">{row.text}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className={row.passed ? "text-[#15803D] font-medium" : "text-[#B91C1C] font-medium"}>
                          {row.passed ? "Pass" : "Fail"}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#525252]">{row.tool_calls}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#525252]">{row.latency_ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
