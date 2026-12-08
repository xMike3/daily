"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { applyAction, localDay, type Action, type AppState } from "@/lib/state";
import type { Meta, Source } from "@/lib/types";

/** Re-renders on an interval and whenever the tab comes back into view. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, intervalMs);
    const onVis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [intervalMs]);
  return now;
}

function toLogin() {
  window.location.href = "/login";
}

/**
 * Fetches one data source, refreshes it on a timer and when the tab regains
 * focus, and keeps the last good result if a refresh fails.
 */
export function useSource<T>(url: string | null, refreshMs: number) {
  const [data, setData] = useState<Source<T> | null>(null);
  const loadedAt = useRef(0);

  const load = useCallback(
    async (extra = "") => {
      if (!url) return;
      try {
        const res = await fetch(url + extra, { cache: "no-store" });
        if (res.status === 401) return toLogin();
        const body = (await res.json()) as Source<T>;
        loadedAt.current = Date.now();
        setData((prev) => (body.status !== "ok" && prev?.status === "ok" ? prev : body));
      } catch {
        setData((prev) =>
          prev?.status === "ok" ? prev : { status: "error", message: "You're offline. This refreshes when you're back." },
        );
      }
    },
    [url],
  );

  useEffect(() => {
    if (!url) return;
    load();
    const t = setInterval(load, refreshMs);
    const onVis = () => {
      if (document.visibilityState === "visible" && Date.now() - loadedAt.current > 60_000) load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [url, refreshMs, load]);

  return { data, reload: load };
}

/**
 * The synced state (to-dos, habits, check-ins, settings). Changes apply
 * instantly on screen, then go to the server one at a time; if the network
 * drops they wait and retry.
 */
export function useAppState() {
  const [state, setState] = useState<AppState | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [offline, setOffline] = useState(false);
  const pending = useRef<Action[]>([]);
  const sending = useRef(false);

  const load = useCallback(async () => {
    if (pending.current.length) return; // don't overwrite changes still on their way
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.status === 401) return toLogin();
      const body = (await res.json()) as { state: AppState; meta: Meta };
      if (pending.current.length) return;
      setState(body.state);
      setMeta(body.meta);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    let rejected = false;
    while (pending.current.length) {
      const action = pending.current[0];
      try {
        const res = await fetch("/api/state", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action, today: localDay() }),
        });
        if (res.status === 401) return toLogin();
        if (res.status === 400) {
          pending.current.shift();
          rejected = true;
          continue;
        }
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { state: AppState };
        pending.current.shift();
        // Replay anything still queued on top of the server's copy.
        setState(pending.current.reduce(applyAction, body.state));
        setOffline(false);
      } catch {
        setOffline(true);
        sending.current = false;
        setTimeout(flush, 5000);
        return;
      }
    }
    sending.current = false;
    if (rejected) load();
  }, [load]);

  const dispatch = useCallback(
    (action: Action) => {
      setState((s) => (s ? applyAction(s, action) : s));
      pending.current.push(action);
      flush();
    },
    [flush],
  );

  useEffect(() => {
    load();
    const t = setInterval(load, 120_000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  return { state, meta, dispatch, offline };
}

const HERE_KEY = "daily:here";

export type Here = { lat: number; lon: number };
export type LocPermission = "unknown" | "granted" | "prompt" | "denied" | "unsupported";

/**
 * This device's location, for when you move between cities. Starts from the
 * last known spot, refreshes quietly when the browser already allows it, and
 * only asks for permission when you tap a button (`locate`). `follow` is null
 * while settings are still loading; `settled` turns true once there's a spot
 * or it's clear there won't be one soon, so data loads once, not twice.
 */
export function useHere(follow: boolean | null) {
  const [here, setHere] = useState<Here | null>(null);
  const [perm, setPerm] = useState<LocPermission>("unknown");
  const [settled, setSettled] = useState(false);
  const allowed = useRef(false);

  const locate = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        allowed.current = true;
        setPerm("granted");
        const next = { lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 };
        // Moves under ~3 km keep the old spot, so nothing refetches for a walk.
        setHere((prev) =>
          prev && Math.abs(prev.lat - next.lat) < 0.03 && Math.abs(prev.lon - next.lon) < 0.03 ? prev : next,
        );
        try {
          localStorage.setItem(HERE_KEY, JSON.stringify(next));
        } catch {}
        setSettled(true);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setPerm("denied");
        setSettled(true);
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 },
    );
  }, []);

  useEffect(() => {
    if (follow === null) return;
    if (!follow) {
      setSettled(true);
      return;
    }
    if (!("geolocation" in navigator)) {
      setPerm("unsupported");
      setSettled(true);
      return;
    }
    let saved: Here | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(HERE_KEY) ?? "null") as Here | null;
    } catch {}
    if (saved) {
      setHere(saved);
      setSettled(true);
    }
    // Don't hold the page for a slow GPS fix: fall back to the connection's guess.
    const giveUp = setTimeout(() => setSettled(true), 4000);

    let alive = true;
    let status: PermissionStatus | null = null;
    const onChange = () => {
      if (!status) return;
      setPerm(status.state);
      if (status.state === "granted") locate();
    };
    (async () => {
      try {
        status = await navigator.permissions.query({ name: "geolocation" });
        if (!alive) return;
        status.addEventListener("change", onChange);
        setPerm(status.state);
        if (status.state === "granted") locate();
        else setSettled(true);
      } catch {
        // No Permissions API: only ask again if this device said yes before.
        if (saved) locate();
        else {
          setPerm("prompt");
          setSettled(true);
        }
      }
    })();

    // You may have travelled since the tab was last open.
    const onVis = () => document.visibilityState === "visible" && allowed.current && locate();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearTimeout(giveUp);
      status?.removeEventListener("change", onChange);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [follow, locate]);

  return { here: follow ? here : null, perm, settled, locate };
}

export function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
