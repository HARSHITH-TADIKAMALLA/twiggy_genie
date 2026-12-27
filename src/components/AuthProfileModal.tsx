import { X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { ALLERGEN_OPTIONS, CITIES, type DietType, type UserProfile } from "../types";

interface AuthProfileModalProps {
  open: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onProfileUpdated: (user: UserProfile) => void;
  onLogout: () => void;
}

const DIET_LABELS: Array<{ id: DietType; label: string }> = [
  { id: "veg", label: "Vegetarian" },
  { id: "jain", label: "Jain" },
  { id: "eggetarian", label: "Eggetarian" },
  { id: "nonveg", label: "Non-veg" },
];

export function AuthProfileModal({
  open,
  user,
  onClose,
  onAuthenticated,
  onProfileUpdated,
  onLogout,
}: AuthProfileModalProps) {
  const [tab, setTab] = useState<"profile" | "login" | "signup">(user ? "profile" : "login");
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState(user?.address ?? "");
  const [city, setCity] = useState(user?.city ?? "Bengaluru");
  const [diet, setDiet] = useState<DietType>(user?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budget, setBudget] = useState<number>(user?.budget ?? 500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!open) return null;

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSavedNotice(false);
    try {
      const res = await api.updateProfile({ name, address, city, diet, allergens, budget });
      onProfileUpdated(res.user);
      setSavedNotice(true);
      setTimeout(() => onClose(), 400);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.login({ email, password });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.signup({
        name: name || email.split("@")[0],
        email,
        password,
        address,
        city,
        diet,
        allergens,
        budget,
      });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign up failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-black/8 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/8">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#171717]">
              {tab === "profile" ? "Dietary profile & address" : tab === "login" ? "Log in to Twiggy" : "Create account"}
            </h2>
            <p className="text-xs text-[#525252] mt-0.5">
              Guardrails enforce these preferences on every cart and MCP tool call.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-[#525252] hover:text-[#171717] hover:bg-black/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="flex items-center gap-1 p-1 bg-[#F4F3EE] rounded-lg w-fit">
            {user && (
              <button
                type="button"
                onClick={() => {
                  setTab("profile");
                  setError(null);
                  setName(user.name);
                  setAddress(user.address);
                  setCity(user.city);
                  setDiet(user.diet);
                  setAllergens(user.allergens);
                  setBudget(user.budget);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === "profile" ? "bg-white text-[#171717] shadow-sm" : "text-[#525252] hover:text-[#171717]"
                }`}
              >
                My profile
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "login" ? "bg-white text-[#171717] shadow-sm" : "text-[#525252] hover:text-[#171717]"
              }`}
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("signup");
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === "signup" ? "bg-white text-[#171717] shadow-sm" : "text-[#525252] hover:text-[#171717]"
              }`}
            >
              Sign up
            </button>
          </div>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto clean-scroll">
          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-xs font-medium border border-[#FECACA]">
              {error}
            </div>
          )}
          {savedNotice && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-[#F0FDF4] text-[#15803D] text-xs font-medium border border-[#BBF7D0]">
              Profile saved and guardrails updated.
            </div>
          )}

          {tab === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1.5">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/12 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/12 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 focus:border-[#C2410C]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Signing in..." : "Log in"}
              </button>
            </form>
          )}

          {(tab === "profile" || tab === "signup") && (
            <form onSubmit={tab === "profile" ? handleSaveProfile : handleSignup} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1.5">Full name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Nair"
                    className="w-full px-3.5 py-2 rounded-lg border border-black/12 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1.5">Default budget (₹)</label>
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    step={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value) || 500)}
                    className="w-full px-3.5 py-2 rounded-lg border border-black/12 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
                  />
                </div>
              </div>

              {tab === "signup" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#525252] mb-1.5">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2 rounded-lg border border-black/12 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#525252] mb-1.5">Password (min 6)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2 rounded-lg border border-black/12 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525252] mb-1.5">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-black/12 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#525252] mb-1.5">Delivery address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, neighborhood, landmark"
                    className="w-full px-3.5 py-2 rounded-lg border border-black/12 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1.5">Dietary preference</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {DIET_LABELS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDiet(opt.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        diet === opt.id
                          ? "bg-[#171717] text-white border-[#171717]"
                          : "bg-white text-[#525252] border-black/12 hover:border-black/30"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525252] mb-1.5">
                  Blocked allergens (never added to cart)
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALLERGEN_OPTIONS.map((opt) => {
                    const active = allergens.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleAllergen(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-[#FEF2F2] text-[#B91C1C] border-[#FCA5A5]"
                            : "bg-white text-[#525252] border-black/12 hover:border-black/30"
                        }`}
                      >
                        {active ? `No ${opt.label}` : opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 gap-3">
                {tab === "profile" ? (
                  <button
                    type="button"
                    onClick={() => {
                      onLogout();
                      onClose();
                    }}
                    className="text-xs font-medium text-[#737373] hover:text-[#B91C1C] transition-colors cursor-pointer"
                  >
                    Switch to new guest
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {loading ? "Saving..." : tab === "profile" ? "Save preferences" : "Create account"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
