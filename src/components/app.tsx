"use client";

import { ThreadList } from "@/components/assistant-ui/elements/thread-list.aui";
import { Thread } from "@/components/assistant-ui/elements/thread.aui";
import { cn } from "@/lib/utils";
import { useChatRuntime } from "@assistant-ui/ai-sdk";
import {
  AssistantRuntimeProvider,
  AuiConfig,
  AuiProvider,
  Suggestions,
  Tools,
  useAui,
  useRemoteThreadListRuntime,
} from "@assistant-ui/react";
import { OpenUICloudProvider } from "@openuidev/react-ui/cloud";
import { LayoutDashboard, MessageSquare, Radar } from "lucide-react";
import { useEffect, useState } from "react";
import { burnSubmit, burnTyping } from "./burn";
import {
  DashboardCard,
  DashboardPanel,
  OpenDashboardProvider,
  useOpenDashboard,
} from "./dashboard";
import { DashboardList } from "./dashboard-list";
import { PosterFire } from "./poster-fire";
import { PosterMark } from "./poster-mark";
import RadarScreen from "./radar";
import { localThreadList } from "./threads";

const token = "/api/frontend-token";

// The dashboard tools run in /api/chat (`dashboards.tools()`); the chat shows a card for each call,
// in the message rather than in the tool-call group.
const dashboardCard = { type: "backend", display: "standalone", render: DashboardCard } as const;

type View = "radar" | "chat";

/**
 * Typing or submitting a question burns (rohan's requirement): embers rise
 * from the input while typing, the fire flares on submit. One set of global
 * listeners covers the chat composer, suggestion strips, and any other
 * question input; preset strips call burnSubmit directly. The effect is
 * decorative only and works with or without THESYS_API_KEY.
 */
function useBurnListeners() {
  useEffect(() => {
    const onInput = (event: Event) => {
      const target = event.target;
      if (
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement &&
          ["text", "search", ""].includes(target.type))
      ) {
        burnTyping(target.closest("[data-slot='aui_composer-shell']") ?? target);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.classList.contains("aui-composer-input")) {
        burnSubmit(target.closest("[data-slot='aui_composer-shell']") ?? target);
      }
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const send = target.closest("button[aria-label='Send message']");
      const suggestion = target.closest(".aui-thread-welcome-suggestion");
      if (send) burnSubmit(send.closest("[data-slot='aui_composer-shell']") ?? send);
      else if (suggestion) burnSubmit(suggestion);
    };
    const onSubmit = (event: Event) => {
      if (event.target instanceof HTMLElement) burnSubmit(event.target);
    };
    document.addEventListener("input", onInput, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, []);
}

/** Live WIB clock for the shell bar. */
function WibClock() {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const tick = () =>
      setNow(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }).format(new Date()),
      );
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="ml-auto hidden items-center gap-2 text-[12px] font-black tracking-[0.08em] text-poster-paper uppercase tabular-nums sm:flex">
      <span aria-hidden className="inline-block size-[8px] bg-poster-red" />
      {now ? `${now} WIB` : "— WIB"}
    </span>
  );
}

export default function App({ apiBaseUrl }: { apiBaseUrl?: string }) {
  const [view, setView] = useState<View>("radar");
  useBurnListeners();
  return (
    <div className="flex h-dvh flex-col overflow-hidden text-foreground">
      {/* Shell bar: a black overprint strip across the top of the wall. */}
      <header className="flex h-[56px] shrink-0 items-center gap-3 border-b-4 border-poster-ink bg-poster-ink px-3 sm:px-4">
        <PosterMark size={38} />
        <span className="flex flex-col leading-tight">
          <span className="font-display text-[16px] tracking-[0.01em] text-poster-paper uppercase">
            Bounty <span className="text-poster-red">Radar</span>
          </span>
          <span className="text-[10.5px] font-black tracking-[0.12em] text-poster-paper/75 uppercase">
            make.fun, live / Burn the Chat
          </span>
        </span>
        <nav className="ml-3 flex gap-2" aria-label="Views">
          {(
            [
              { id: "radar", label: "Radar", icon: Radar },
              { id: "chat", label: "Chat", icon: MessageSquare },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={cn(
                "flex items-center gap-1.5 border-[3px] px-3 py-1.5 text-[13px] font-black tracking-wide uppercase",
                "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                view === id
                  ? "border-poster-paper bg-poster-red text-white shadow-[3px_3px_0_rgba(240,230,210,0.55)]"
                  : "border-poster-paper/60 bg-transparent text-poster-paper hover:bg-poster-yellow hover:text-poster-ink",
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </nav>
        {view === "chat" ? (
          <span className="ml-auto hidden text-[11.5px] font-black tracking-[0.08em] text-poster-paper uppercase md:block">
            Chat needs THESYS_API_KEY — Radar runs without a key
          </span>
        ) : (
          <WibClock />
        )}
      </header>
      <div className="min-h-0 flex-1">
        {view === "radar" ? <RadarScreen /> : <ChatApp apiBaseUrl={apiBaseUrl} />}
      </div>
      {/* The fire band sits in layout flow: content ends where it begins,
          so rest flames never cover text (see poster-fire.tsx). */}
      <PosterFire />
    </div>
  );
}

function ChatApp({ apiBaseUrl }: { apiBaseUrl?: string }) {
  // Each thread posts to /api/chat, which runs the dashboard tools on the server. Threads are
  // kept in this browser (src/components/threads.tsx), not in OpenUI Cloud.
  const runtime = useRemoteThreadListRuntime({
    runtimeHook: () => useChatRuntime(),
    adapter: localThreadList,
  });
  return (
    // The dashboards' renderers and list read OpenUI Cloud through this provider: it fetches the
    // frontend token from /api/frontend-token and refreshes it before it expires.
    <OpenUICloudProvider token={token} apiBaseUrl={apiBaseUrl}>
      <AssistantRuntimeProvider runtime={runtime}>
        <Scopes />
      </AssistantRuntimeProvider>
    </OpenUICloudProvider>
  );
}

function Scopes() {
  const aui = useAui();
  const config = AuiConfig({
    tools: Tools({ toolkit: { create_dashboard: dashboardCard, edit_dashboard: dashboardCard } }),
    suggestions: Suggestions([
      "Which bounties are open, and which closes soonest?",
      "Build a dashboard of my entries (@agentic): ranks and prizes",
      "Has europa-nova entered the deckbuilder bounty? Build the dashboard",
      "Pinball leaderboard: who is top 10 and what are their judge win rates?",
    ]),
  });
  return (
    <AuiProvider extends={aui} config={config}>
      <OpenDashboardProvider>
        <Layout />
      </OpenDashboardProvider>
    </AuiProvider>
  );
}

function Layout() {
  const { open } = useOpenDashboard();
  return (
    <div className="flex h-full overflow-hidden">
      {/* With a dashboard open, the sidebar makes room for it below 1280px.
          The fire band below the app column keeps the list clear of flames. */}
      <aside
        className={cn(
          "poster-sheet hidden w-64 shrink-0 flex-col gap-3 border-r-[3px] border-poster-ink p-3 text-sidebar-foreground min-[900px]:flex",
          open && "min-[900px]:max-[1279px]:hidden",
        )}
      >
        <div className="flex items-center gap-2.5 px-1 pt-1">
          <PosterMark size={34} />
          <span className="flex flex-col leading-tight">
            <span className="font-display text-[14px] uppercase">
              Bounty <span className="text-poster-red">Radar</span>
            </span>
            <span className="text-[10px] font-black tracking-[0.12em] uppercase opacity-75">
              Chat + Dashboards
            </span>
          </span>
        </div>
        <Sidebar />
      </aside>
      {/* With a dashboard open, the chat narrows to a column beside it.
          The composer sits above the in-flow fire band. */}
      <main
        className={cn(
          "min-w-0 flex-1",
          open && "hidden min-[900px]:block min-[900px]:w-[440px] min-[900px]:flex-none",
        )}
      >
        <Thread components={{ Welcome }} />
      </main>
      {open && (
        <aside className="fixed inset-0 z-40 min-w-0 flex-1 min-[900px]:static min-[900px]:z-auto">
          {/* Keyed by the card or row that opened it, so each opens a fresh panel. */}
          <DashboardPanel
            key={open.key}
            {...("id" in open ? { id: open.id } : { response: open.response })}
          />
        </aside>
      )}
    </div>
  );
}

const tabs = [
  { id: "chats", label: "Chats", icon: MessageSquare },
  { id: "dashboards", label: "Dashboards", icon: LayoutDashboard },
] as const;

/** Two tabs: the user's chats, kept in this browser, and their dashboards in OpenUI Cloud. */
function Sidebar() {
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("chats");
  return (
    <>
      <div
        role="tablist"
        className="grid grid-cols-2 gap-1.5 border-[3px] border-poster-ink bg-poster-paper-bright p-1.5 shadow-[4px_4px_0_rgba(0,0,0,0.35)]"
      >
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "flex items-center justify-center gap-1.5 px-2 py-1 text-xs font-black tracking-wide uppercase",
              tab === id
                ? "bg-poster-red text-white"
                : "text-poster-ink hover:bg-poster-yellow",
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>
      {tab === "chats" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ThreadList />
        </div>
      ) : (
        <DashboardList />
      )}
    </>
  );
}

/** The chat's empty state, above assistant-ui's suggestions. */
function Welcome() {
  return (
    <div className="mb-6 flex flex-col items-start gap-2.5 px-2">
      <PosterMark size={48} />
      <p className="overprint">Pasted live · make.fun bounty wall</p>
      <h1 className="font-display text-[30px] leading-[0.95] uppercase">
        Bounty <span className="text-poster-red">Radar</span> — Chat
      </h1>
      <p className="max-w-xl text-[15px] font-bold">
        Ask about make.fun bounties and the answer is a dashboard beside the chat, built from
        live public API data. Type a question and the wall starts to burn.
      </p>
      <p className="text-[12px] font-black tracking-[0.08em] uppercase opacity-75">
        Chat needs THESYS_API_KEY. The Radar tab runs without a key.
      </p>
    </div>
  );
}
