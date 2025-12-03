// hooks/useIdleTimer.ts
import { useEffect, useRef } from "react";

export function useIdleTimer(onIdle: () => void, idleTime: number = 5 * 60 * 1000) {
    const timerRef = useRef<NodeJS.Timeout | null>(null);

    const resetTimer = () => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
        }
        timerRef.current = setTimeout(onIdle, idleTime);
    };

    useEffect(() => {
        // List of events that signify user activity.
        const events = ["mousemove", "keydown", "scroll", "touchstart"];
        events.forEach((event) => window.addEventListener(event, resetTimer));

        // Start timer initially.
        resetTimer();

        return () => {
            events.forEach((event) => window.removeEventListener(event, resetTimer));
            if (timerRef.current) {
                clearTimeout(timerRef.current);
            }
        };
    }, [idleTime, onIdle]);
}
