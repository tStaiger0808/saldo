import { Link } from "@tanstack/react-router";
import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../i18n/react.tsx";
import type { Role } from "../lib/labels.ts";
import { useKeyText } from "./Shortcuts.tsx";

type StepId =
  | "welcome"
  | "overview"
  | "accounts"
  | "transactions"
  | "analysis"
  | "contracts"
  | "search"
  | "sync"
  | "tasks"
  | "notifications"
  | "chat"
  | "amounts"
  | "user"
  | "setup";

/** `target` is the `data-tour` value of the element the step points at; steps without one sit in the middle. */
const WELCOME: { id: StepId; target?: string } = { id: "welcome" };
const STEPS: { id: StepId; target?: string }[] = [
  WELCOME,
  { id: "overview", target: "go-overview" },
  { id: "accounts", target: "go-accounts" },
  { id: "transactions", target: "go-transactions" },
  { id: "analysis", target: "go-analysis" },
  { id: "contracts", target: "go-contracts" },
  { id: "search", target: "palette" },
  { id: "sync", target: "sync" },
  { id: "tasks", target: "tasks" },
  { id: "notifications", target: "notifications" },
  { id: "chat", target: "chat" },
  { id: "amounts", target: "amounts" },
  { id: "user", target: "user" },
  { id: "setup" },
];

const SETUP_LINKS = [
  { to: "/einstellungen/bankverbindungen", label: "tour.setupLinks.banks" },
  { to: "/einstellungen/benutzer", label: "tour.setupLinks.people" },
  { to: "/einstellungen/sicherung", label: "tour.setupLinks.backup" },
] as const;

const RING = 6;
const GAP = 12;
const EDGE = 8;

const tourElement = (target: string) => document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
const shown = (element: HTMLElement | null): element is HTMLElement => element !== null && element.getClientRects().length > 0;

/** The element a step points at; on phones the tabs and tools hide in the menu, so the step points at its button. */
function resolve(target: string | undefined): { element: HTMLElement | null; inMenu: boolean } {
  const element = target ? tourElement(target) : null;
  if (!element || shown(element)) return { element, inMenu: false };
  const menu = tourElement("menu");
  return shown(menu) ? { element: menu, inMenu: true } : { element: null, inMenu: false };
}

/**
 * A short walk through the top bar in a modal dialog: a ring marks one control at a time and a card beside it says what
 * it is for. Steps for controls this person does not have (no bank to fetch, no AI) are left out.
 */
export function Tour({ role, onClose }: { role: Role; onClose: () => void }) {
  const t = useT();
  const keys = useKeyText().comboOf("palette");
  const [steps] = useState(() =>
    STEPS.filter((step) => (step.id === "setup" ? role === "superuser" : !step.target || tourElement(step.target) !== null)),
  );
  const [index, setIndex] = useState(0);
  const [, setLayout] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const textId = useId();
  const step = steps[index] ?? WELCOME;
  const last = index === steps.length - 1;
  const { element, inMenu } = resolve(step.target);

  useEffect(() => {
    const trigger = document.activeElement;
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    primary.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  // Rotating a phone or resizing the window can move a control into or out of the menu.
  useEffect(() => {
    const relayout = () => setLayout((n) => n + 1);
    window.addEventListener("resize", relayout);
    return () => window.removeEventListener("resize", relayout);
  }, []);

  useLayoutEffect(() => {
    const node = card.current;
    const mark = ring.current;
    if (!node || !mark) return;
    const place = () => {
      if (!element) return;
      const r = element.getBoundingClientRect();
      Object.assign(mark.style, {
        top: `${r.top - RING}px`,
        left: `${r.left - RING}px`,
        width: `${r.width + 2 * RING}px`,
        height: `${r.height + 2 * RING}px`,
      });
      const below = r.bottom + RING + GAP;
      const top = below + node.offsetHeight <= window.innerHeight - EDGE ? below : Math.max(EDGE, r.top - RING - GAP - node.offsetHeight);
      const left = Math.max(EDGE, Math.min(r.left + r.width / 2 - node.offsetWidth / 2, window.innerWidth - node.offsetWidth - EDGE));
      node.style.top = `${top}px`;
      node.style.left = `${left}px`;
    };
    place();
    window.addEventListener("scroll", place, true);
    return () => window.removeEventListener("scroll", place, true);
  });

  // "Zurück" disappears on the first step, so focus moves to the button that stays.
  const go = (step: 1 | -1) => {
    setIndex((current) => Math.max(0, Math.min(steps.length - 1, current + step)));
    primary.current?.focus();
  };

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.target instanceof HTMLAnchorElement) return;
    if (event.key === "ArrowRight") go(1);
    else if (event.key === "ArrowLeft") go(-1);
    else return;
    event.preventDefault();
  }

  const title = t(`tour.steps.${step.id}.title`);
  return (
    <dialog
      ref={dialog}
      className="tour"
      aria-labelledby={titleId}
      aria-describedby={textId}
      data-centered={element ? undefined : true}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <div ref={ring} className="tour-ring" aria-hidden="true" hidden={!element} />
      <div ref={card} className="tour-card">
        <p className="tour-progress">{t("tour.progress", { current: index + 1, total: steps.length })}</p>
        <h2 id={titleId} className="tour-title">
          {step.id === "search" && keys ? `${title} (${keys})` : title}
        </h2>
        <p id={textId}>
          {t(`tour.steps.${step.id}.text`)}
          {inMenu && ` ${t("tour.inMenu")}`}
        </p>
        {step.id === "setup" && (
          <ul className="tour-links">
            {SETUP_LINKS.map((link) => (
              <li key={link.to}>
                <Link to={link.to} onClick={onClose}>
                  {t(link.label)}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="tour-actions">
          {!last && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
              {t("tour.skip")}
            </button>
          )}
          {index > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => go(-1)}>
              {t("tour.back")}
            </button>
          )}
          <button ref={primary} type="button" className="btn btn-sm btn-primary" onClick={last ? onClose : () => go(1)}>
            {last ? t("tour.done") : t("tour.next")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
