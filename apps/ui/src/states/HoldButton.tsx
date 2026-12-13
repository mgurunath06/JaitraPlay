import { useEffect, useRef, type ComponentProps } from "react";

export function HoldButton({ onHeld, ...props }: ComponentProps<"button"> & { onHeld: () => void }) {
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => { window.clearTimeout(timer.current); timer.current = undefined; };
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => { cancel(); window.removeEventListener("blur", cancel); };
  }, []);
  const start = () => {
    if (timer.current === undefined) timer.current = window.setTimeout(() => { cancel(); onHeld(); }, 2000);
  };
  return <button {...props} type="button" onPointerDown={event => { if (event.button === 0) start(); }}
    onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onBlur={cancel}
    onKeyDown={event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (!event.repeat) start(); }
    }} onKeyUp={cancel} onClick={event => event.preventDefault()} />;
}
