import { Component, useState, useEffect, type ReactNode } from "react";
import type { State } from "./model";
export interface Session {
  userId: string;
  provider: "google";
  permissions: string[];
}
export interface Cloud {
  session(): Promise<Session | null>;
  load(): Promise<State>;
  save(data: State): Promise<void>;
}
export interface SummaryData {
  weather: { celsius: number; condition: string };
  calendar: { start: string; title: string }[];
  workout: string[];
  health: { steps: number; sleepMinutes: number };
  spending: { amount: number; currency: string };
  stocks: { value: number; currency: string };
  vehicle: { name: string; due: string }[];
  home: { task: string; due: string }[];
  automation: { name: string; ok: boolean }[];
}
type Provider<K extends keyof SummaryData> = {
  id: K;
  load: (signal: AbortSignal) => Promise<SummaryData[K]>;
  render: (data: SummaryData[K]) => ReactNode;
};
export function summary<K extends keyof SummaryData>(p: Provider<K>) {
  return {
    id: p.id,
    fetch: async (s: AbortSignal) => p.render(await p.load(s)),
  };
}
const providers: ReturnType<typeof summary>[] = [];
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
function Card({ provider }: { provider: (typeof providers)[number] }) {
  const [view, set] = useState<ReactNode>(null);
  useEffect(() => {
    const c = new AbortController();
    provider
      .fetch(c.signal)
      .then((v) => {
        if (!c.signal.aborted) set(v);
      })
      .catch(() => set(null));
    return () => c.abort();
  }, [provider]);
  return view ? <section className="panel p-4">{view}</section> : null;
}
export function Summaries() {
  return providers.map((p) => (
    <Boundary key={p.id}>
      <Card provider={p} />
    </Boundary>
  ));
}
