"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { customFetch } from "./customFetch";

export type AmrStatus = "loading" | "enabled" | "disabled" | "error";

export async function fetchAmrStatus(): Promise<"enabled" | "disabled"> {
    const response = await customFetch("applicationsettings/amr");
    if (response?.success !== true) throw new Error(response?.message || "Unable to load AMR setting.");
    if (typeof response.enabled !== "boolean") throw new Error("Invalid AMR setting returned by server.");
    return response.enabled ? "enabled" : "disabled";
}

export function notifyAmrSettingChanged() {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("amr-setting-changed"));
}

export function useAmrSetting(scope?: unknown) {
    const [status, setStatus] = useState<AmrStatus>("loading");
    const sequence = useRef(0);
    const refresh = useCallback(async (): Promise<AmrStatus> => {
        const request = ++sequence.current;
        try {
            const next = await fetchAmrStatus();
            if (request === sequence.current) setStatus(next);
            return next;
        } catch {
            if (request === sequence.current) setStatus("error");
            return "error";
        }
    }, []);
    useEffect(() => {
        setStatus("loading");
        void refresh();
        const update = () => { void refresh(); };
        window.addEventListener("focus", update);
        window.addEventListener("amr-setting-changed", update);
        const timer = window.setInterval(update, 30000);
        return () => {
            sequence.current++;
            window.clearInterval(timer);
            window.removeEventListener("focus", update);
            window.removeEventListener("amr-setting-changed", update);
        };
    }, [refresh, scope]);
    return { status, refresh };
}
