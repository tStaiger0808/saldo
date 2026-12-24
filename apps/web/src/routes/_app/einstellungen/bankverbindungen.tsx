import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { type ReactNode, useId, useRef, useState } from "react";
import { ConnectionMenu } from "../../../components/AccountActions.tsx";
import { BankBadge, connectionLogoUrl } from "../../../components/AccountBits.tsx";
import {
  AcceptField,
  type BankingSettings,
  type Connection,
  coveredText,
  Footer,
  providerName,
  type UnofficialProvider,
  UnofficialWarning,
} from "../../../components/BankDialogs.tsx";
import { CopyButton } from "../../../components/Bits.tsx";
import { FormDialog } from "../../../components/Dialog.tsx";
import { Field } from "../../../components/Field.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { Banner, NoticeBanner, Status, type StatusTone, Tag } from "../../../components/Status.tsx";
import type { MessageKey, Translate } from "../../../i18n/index.ts";
import { useI18n, useT } from "../../../i18n/react.tsx";
import { type Notice, useAction, useNotice } from "../../../lib/action.ts";
import type { Formatter } from "../../../lib/format.ts";
import { focusFirstInvalid, useFormErrors } from "../../../lib/forms.ts";
import {
  getBankConnectionsFn,
  getBankingSettingsFn,
  recheckEnableBankingFn,
  saveEnableBankingSettingsFn,
  saveFintsSettingsFn,
  setSyncScheduleFn,
  setUnofficialProviderFn,
} from "../../../server/functions/banking.ts";

export const Route = createFileRoute("/_app/einstellungen/bankverbindungen")({
  // Connections of everyone else live on the accounts page now; only the instance setup stays here.
  beforeLoad: ({ context }) => {
    if (context.user.role !== "superuser") throw redirect({ to: "/konten" });
  },
  loader: async () => {
    const [settings, connections] = await Promise.all([getBankingSettingsFn(), getBankConnectionsFn()]);
    return { settings, connections };
  },
  component: BankingSection,
});

type DialogKind = "enable_banking" | "fints" | UnofficialProvider | "schedule";

function BankingSection() {
  const { settings, connections } = Route.useLoaderData();
  const { notice, setNotice, clear } = useNotice();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const t = useT();
  const close = () => setDialog(null);
  const done = (n: Notice) => {
    setDialog(null);
    setNotice(n);
  };

  return (
    <>
      <NoticeBanner notice={notice} onClose={clear} />
      <p className="muted measure">{t("banking.page.intro")}</p>
      <section className="card" aria-labelledby="access-title">
        <div className="card-head">
          <h2 id="access-title">{t("banking.page.accessTitle")}</h2>
        </div>
        <ul className="list">
          <ProviderRow provider="enable_banking" settings={settings} onOpen={() => setDialog("enable_banking")} />
          <ProviderRow provider="fints" settings={settings} onOpen={() => setDialog("fints")} />
          <UnofficialRow provider="trade_republic" enabled={settings.unofficial.trade_republic} onOpen={setDialog} onNotice={setNotice} />
          <UnofficialRow provider="givve" enabled={settings.unofficial.givve} onOpen={setDialog} onNotice={setNotice} />
          <ScheduleRow schedule={settings.schedule} onOpen={() => setDialog("schedule")} />
        </ul>
      </section>
      <Connections connections={connections} schedule={settings.schedule} onNotice={setNotice} />
      {dialog === "enable_banking" && <EnableBankingDialog settings={settings} onClose={close} onDone={done} />}
      {dialog === "fints" && <FintsDialog settings={settings} onClose={close} onDone={done} />}
      {(dialog === "trade_republic" || dialog === "givve") && <UnofficialDialog provider={dialog} onClose={close} onDone={done} />}
      {dialog === "schedule" && (
        <ScheduleDialog schedule={settings.schedule} timeZone={settings.serverTimeZone} onClose={close} onDone={done} />
      )}
    </>
  );
}

/** One line per access: what it is, whether it works, and the one thing to do with it. */
function AccessRow({
  name,
  brand = false,
  description,
  status,
  action,
}: {
  name: string;
  brand?: boolean;
  description: string;
  status: { tone: StatusTone; text: string; detail?: string };
  action: ReactNode;
}) {
  return (
    <li className="list-row">
      <span className="list-main">
        <span className="list-title">
          <span className={brand ? "brand-name" : undefined}>{name}</span>
          <Status tone={status.tone} emphasis={status.tone === "danger" ? "urgent" : undefined} inline detail={status.detail}>
            {status.text}
          </Status>
        </span>
        <span className="list-sub">{description}</span>
      </span>
      <span className="list-actions">{action}</span>
    </li>
  );
}

function RowButton({ label, name, primary = false, onClick }: { label: string; name: string; primary?: boolean; onClick: () => void }) {
  const t = useT();
  return (
    <button type="button" className={primary ? "btn btn-sm btn-primary" : "btn btn-sm"} aria-haspopup="dialog" onClick={onClick}>
      {label}
      <span className="visually-hidden">{t("banking.nameSuffix", { name })}</span>
    </button>
  );
}

const CHECK_TONES: Record<"ok" | "inactive" | "invalid", StatusTone> = { ok: "ok", inactive: "warn", invalid: "danger" };

function ProviderRow({
  provider,
  settings,
  onOpen,
}: {
  provider: "enable_banking" | "fints";
  settings: BankingSettings;
  onOpen: () => void;
}) {
  const { t, f } = useI18n();
  const ready = settings.available.includes(provider);
  const name = providerName(t, provider);
  const check = provider === "enable_banking" ? settings.enableBanking.check : null;
  const status = !ready
    ? { tone: "neutral" as const, text: t("banking.page.providerOff") }
    : check && check.status !== "ok"
      ? {
          tone: CHECK_TONES[check.status],
          text: t(`banking.page.checkStatus.${check.status}`),
          detail: t("banking.page.checkedAt", { date: f.dateTime(check.checkedAt) }),
        }
      : { tone: "ok" as const, text: t("banking.page.providerReady") };
  return (
    <AccessRow
      name={name}
      brand
      description={t(`banking.providers.${provider}.description`)}
      status={status}
      action={<RowButton label={ready ? t("common.edit") : t("banking.page.setUp")} name={name} primary={!ready} onClick={onOpen} />}
    />
  );
}

/** Off by default; turning one on takes the confirmed warning in a dialog, turning it off works at once. */
function UnofficialRow({
  provider,
  enabled,
  onOpen,
  onNotice,
}: {
  provider: UnofficialProvider;
  enabled: boolean;
  onOpen: (provider: UnofficialProvider) => void;
  onNotice: (n: Notice) => void;
}) {
  const t = useT();
  const save = useAction(setUnofficialProviderFn);
  const name = providerName(t, provider);

  async function turnOff() {
    const result = await save.run({ data: { provider, enabled: false, acknowledged: false } });
    if (result.ok) onNotice({ tone: "ok", text: t("banking.page.unofficialOff", { name }) });
    else if (save.error) onNotice({ tone: "danger", text: save.error });
  }

  return (
    <AccessRow
      name={name}
      description={t(`banking.providers.${provider}.description`)}
      status={
        enabled
          ? { tone: "warn", text: t("banking.page.unofficialEnabled") }
          : { tone: "neutral", text: t("banking.page.unofficialDisabled") }
      }
      action={
        enabled ? (
          <button type="button" className="btn btn-sm" disabled={save.busy} aria-busy={save.busy} onClick={turnOff}>
            {t("banking.page.turnOff")}
            <span className="visually-hidden">{t("banking.nameSuffix", { name })}</span>
          </button>
        ) : (
          <RowButton label={t("banking.page.turnOn")} name={name} onClick={() => onOpen(provider)} />
        )
      }
    />
  );
}

function ScheduleRow({ schedule, onOpen }: { schedule: BankingSettings["schedule"]; onOpen: () => void }) {
  const t = useT();
  const name = t("banking.page.schedule.title");
  return (
    <AccessRow
      name={name}
      description={
        schedule.enabled
          ? t("banking.page.schedule.summaryOn", { times: schedule.times.join(", ") })
          : t("banking.page.schedule.summaryOff")
      }
      status={
        schedule.enabled
          ? { tone: "ok", text: t("banking.page.schedule.statusOn") }
          : { tone: "neutral", text: t("banking.page.schedule.statusOff") }
      }
      action={<RowButton label={t("banking.page.change")} name={name} onClick={onOpen} />}
    />
  );
}

type SetupStep = { readonly text: MessageKey; readonly link?: { readonly label: MessageKey; readonly href: string } };

const SETUP_STEPS = {
  enable_banking: [
    {
      text: "banking.page.setup.enable_banking.step1",
      link: { label: "banking.page.setup.enable_banking.step1Link", href: "https://enablebanking.com/cp/" },
    },
    { text: "banking.page.setup.enable_banking.step2" },
    {
      text: "banking.page.setup.enable_banking.step3",
      link: { label: "banking.page.setup.enable_banking.step3Link", href: "https://enablebanking.com/docs/api/linked-accounts/" },
    },
    { text: "banking.page.setup.enable_banking.step4" },
  ],
  fints: [
    {
      text: "banking.page.setup.fints.step1",
      link: { label: "banking.page.setup.fints.step1Link", href: "https://www.fints.org/de/hersteller/produktregistrierung" },
    },
    { text: "banking.page.setup.fints.step2" },
    { text: "banking.page.setup.fints.step3" },
    { text: "banking.page.setup.fints.step4" },
  ],
} as const satisfies Record<"enable_banking" | "fints", readonly SetupStep[]>;

/** Open until the provider is set up, so whoever sets up an instance first sees what to apply for and where. */
function ProviderSetup({ provider, ready }: { provider: "enable_banking" | "fints"; ready: boolean }) {
  const t = useT();
  return (
    <details className="provider-setup" open={!ready || undefined}>
      <summary>{t(`banking.page.setup.${provider}.summary`)}</summary>
      <ol className="measure">
        {SETUP_STEPS[provider].map((step) => (
          <li key={step.text}>
            {t(step.text)}
            {"link" in step && (
              <>
                {" "}
                <a href={step.link.href} target="_blank" rel="noreferrer">
                  {t(step.link.label)}
                  <span className="visually-hidden"> {t("common.opensInNewTab")}</span>
                </a>
              </>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

function UnofficialDialog({
  provider,
  onClose,
  onDone,
}: {
  provider: UnofficialProvider;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const t = useT();
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const save = useAction(setUnofficialProviderFn);
  const name = providerName(t, provider);

  async function submit() {
    if (!accepted) {
      setError(t("banking.unofficial.acceptRequired"));
      return;
    }
    const result = await save.run({ data: { provider, enabled: true, acknowledged: true } });
    if (result.ok) onDone({ tone: "ok", text: t("banking.page.unofficialOn", { name }) });
  }

  return (
    <FormDialog
      title={t("banking.page.enable", { name })}
      variant="wide"
      onClose={onClose}
      onSubmit={submit}
      footer={<Footer busy={save.busy} label={t("banking.page.enable", { name })} onClose={onClose} />}
    >
      {save.error && <Banner tone="danger">{save.error}</Banner>}
      <p className="muted measure">{t("banking.page.unofficialIntro")}</p>
      <UnofficialWarning provider={provider} />
      <AcceptField
        checked={accepted}
        error={error}
        onChange={(value) => {
          setAccepted(value);
          setError(undefined);
        }}
      />
    </FormDialog>
  );
}

function FintsDialog({ settings, onClose, onDone }: { settings: BankingSettings; onClose: () => void; onDone: (n: Notice) => void }) {
  const [productId, setProductId] = useState(settings.fints.productId ?? "");
  const [version, setVersion] = useState(settings.fints.productVersion ?? "");
  const { form, errors, check, clear } = useFormErrors<{ productId: string; version: string }>();
  const save = useAction(saveFintsSettingsFn);
  const t = useT();

  async function submit() {
    if (
      !check({
        productId: /^[A-Za-z0-9]{1,25}$/.test(productId.trim()) ? undefined : t("banking.page.productIdFormat"),
        version: /^[A-Za-z0-9.]*$/.test(version.trim()) ? undefined : t("banking.page.productVersionFormat"),
      })
    )
      return;
    const result = await save.run({ data: { productId: productId.trim(), productVersion: version.trim() } });
    if (result.ok) onDone({ tone: "ok", text: t("banking.page.productIdSaved") });
  }

  return (
    <FormDialog
      title={t("banking.page.setUpTitle", { name: providerName(t, "fints") })}
      variant="wide"
      onClose={onClose}
      onSubmit={submit}
      formRef={form}
      footer={<Footer busy={save.busy} label={t("common.save")} onClose={onClose} />}
    >
      {save.error && <Banner tone="danger">{save.error}</Banner>}
      <ProviderSetup provider="fints" ready={settings.available.includes("fints")} />
      <Field label={t("banking.page.productIdLabel")} hint={t("banking.page.productIdHint")} error={errors.productId}>
        {(control) => (
          <input
            {...control}
            className="mono"
            value={productId}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setProductId(event.target.value);
              clear("productId");
            }}
          />
        )}
      </Field>
      <Field label={t("banking.page.productVersionLabel")} hint={t("banking.page.productVersionHint")} error={errors.version}>
        {(control) => (
          <input
            {...control}
            className="mono"
            value={version}
            placeholder="1.0"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setVersion(event.target.value);
              clear("version");
            }}
          />
        )}
      </Field>
    </FormDialog>
  );
}

/** Stays open when the check finds a problem, so its result and "Erneut prüfen" are right there. */
function EnableBankingDialog({
  settings,
  onClose,
  onDone,
}: {
  settings: BankingSettings;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const redirectId = useId();
  const [appId, setAppId] = useState(settings.enableBanking.appId ?? "");
  const [key, setKey] = useState("");
  const [fileError, setFileError] = useState<string | undefined>();
  const [keyInput, setKeyInput] = useState<"text" | "file">("text");
  const [keyFile, setKeyFile] = useState<string | null>(null);
  const { form, errors, check, clear } = useFormErrors<{ appId: string; key: string }>();
  const save = useAction(saveEnableBankingSettingsFn);
  const recheck = useAction(recheckEnableBankingFn);
  const [warning, setWarning] = useState<string | null>(null);
  const { t, f } = useI18n();
  const result = settings.enableBanking.check;

  async function submit() {
    if (
      !check({
        appId: appId.trim() ? undefined : t("banking.page.appIdRequired"),
        key: key.trim() || settings.enableBanking.keySet ? undefined : t("banking.page.keyRequired"),
      })
    )
      return;
    const saved = await save.run({ data: { appId: appId.trim(), privateKey: key.trim() || undefined } });
    if (!saved.ok) return;
    setKey("");
    setKeyFile(null);
    if (saved.value.status === "ok") onDone({ tone: "ok", text: saved.value.message });
    else setWarning(saved.value.message);
  }

  return (
    <FormDialog
      title={t("banking.page.setUpTitle", { name: providerName(t, "enable_banking") })}
      variant="wide"
      onClose={onClose}
      onSubmit={submit}
      formRef={form}
      footer={<Footer busy={save.busy} label={t("banking.page.saveAndCheck")} onClose={onClose} />}
    >
      {save.error && <Banner tone="danger">{save.error}</Banner>}
      {warning && <Banner tone="warn">{warning}</Banner>}
      <ProviderSetup provider="enable_banking" ready={settings.available.includes("enable_banking")} />
      <div className="field">
        <label className="field-label" htmlFor={redirectId}>
          {t("banking.page.redirectUrl")}
        </label>
        <div className="copy-field">
          <input id={redirectId} className="mono" readOnly value={settings.redirectUrl} aria-describedby={`${redirectId}-hint`} />
          <CopyButton text={settings.redirectUrl} label={t("banking.page.copyAddress")} />
        </div>
        <span id={`${redirectId}-hint`} className="field-hint">
          {t("banking.page.redirectHint")}
        </span>
      </div>
      <Field label={t("banking.page.appId")} error={errors.appId}>
        {(control) => (
          <input
            {...control}
            className="mono"
            value={appId}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setAppId(event.target.value);
              clear("appId");
            }}
          />
        )}
      </Field>
      <fieldset className="field">
        <legend className="field-label">{t("banking.page.privateKey")}</legend>
        <div className="segmented">
          <button type="button" aria-pressed={keyInput === "text"} onClick={() => setKeyInput("text")}>
            {t("banking.page.pasteText")}
          </button>
          <button type="button" aria-pressed={keyInput === "file"} onClick={() => setKeyInput("file")}>
            {t("banking.page.uploadFile")}
          </button>
        </div>
        {keyInput === "text" ? (
          <Field
            label={t("banking.page.keyAsText")}
            hideLabel
            hint={settings.enableBanking.keySet ? t("banking.page.keyStoredText") : t("banking.page.keyTextHint")}
            error={errors.key}
          >
            {(control) => (
              <textarea
                {...control}
                className="mono"
                value={key}
                spellCheck={false}
                placeholder="-----BEGIN PRIVATE KEY-----"
                onChange={(event) => {
                  setKey(event.target.value);
                  setKeyFile(null);
                  clear("key");
                }}
              />
            )}
          </Field>
        ) : (
          <Field
            label={t("banking.page.keyFile")}
            hideLabel
            hint={keyFile ? undefined : settings.enableBanking.keySet ? t("banking.page.keyStoredFile") : t("banking.page.keyFileHint")}
            error={fileError ?? errors.key}
          >
            {(control) => (
              <div className="file-picker">
                <input
                  {...control}
                  type="file"
                  className="visually-hidden"
                  accept=".pem,.key,application/x-pem-file,text/plain"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    setFileError(undefined);
                    if (!file) return;
                    // A PEM private key is a few kilobytes; anything far larger is the wrong file.
                    if (file.size > 16_384) {
                      setFileError(t("banking.page.fileTooLarge"));
                      return;
                    }
                    const text = (await file.text()).trim();
                    if (!text.includes("PRIVATE KEY")) {
                      setFileError(t("banking.page.fileNoKey"));
                      return;
                    }
                    setKey(text);
                    setKeyFile(file.name);
                    clear("key");
                  }}
                />
                <label htmlFor={control.id} className="btn">
                  <Icon name="upload" size={18} /> {keyFile ? t("banking.page.chooseOtherFile") : t("banking.page.chooseFile")}
                </label>
                <span className={keyFile ? "mono" : "muted"}>{keyFile ?? t("banking.page.noFile")}</span>
              </div>
            )}
          </Field>
        )}
      </fieldset>
      {result && (
        <section className="stack-sm" aria-labelledby="check-title">
          <div className="row-between">
            <h3 id="check-title">{t("banking.page.checkTitle")}</h3>
            <button type="button" className="btn btn-sm" disabled={recheck.busy} aria-busy={recheck.busy} onClick={() => recheck.run()}>
              <Icon name="sync" size={16} /> {t("banking.page.recheck")}
            </button>
          </div>
          {recheck.error && <Banner tone="danger">{recheck.error}</Banner>}
          <Status
            tone={CHECK_TONES[result.status]}
            emphasis={result.status === "ok" ? undefined : "notice"}
            inline
            detail={t("banking.page.checkedAt", { date: f.dateTime(result.checkedAt) })}
          >
            {t(`banking.page.checkStatus.${result.status}`)}
          </Status>
          <p>{result.message}</p>
          <dl className="facts">
            <dt>{t("banking.page.app")}</dt>
            <dd>{result.appName ?? "–"}</dd>
            <dt>{t("banking.page.environment")}</dt>
            <dd>{result.environment ?? "–"}</dd>
            <dt>{t("banking.page.redirectUrl")}</dt>
            <dd>{result.redirectRegistered ? t("banking.page.registered") : t("banking.page.notRegistered")}</dd>
          </dl>
        </section>
      )}
    </FormDialog>
  );
}

function connectionStatus(c: Connection, t: Translate, f: Formatter): { tone: StatusTone; text: string; detail?: string } {
  if (c.activeJobId) return { tone: "info", text: t("banking.page.status.syncRunning") };
  if (c.status === "error") return { tone: "danger", text: t("common.fields.error"), detail: c.lastError || undefined };
  if (c.status === "no_accounts") {
    return { tone: "warn", text: t("banking.page.status.noAccountsReleased"), detail: t("banking.authorizedNoAccounts", { name: c.name }) };
  }
  if (c.status === "new") {
    return {
      tone: "warn",
      text: c.provider === "enable_banking" ? t("banking.page.status.authorizationMissing") : t("banking.page.status.notChecked"),
    };
  }
  if (c.status === "needs_reauth") return { tone: "warn", text: t("banking.page.status.reloginNeeded"), detail: c.lastError || undefined };
  if (c.consentValidUntil && new Date(c.consentValidUntil) < new Date())
    return {
      tone: "warn",
      text: t("banking.page.status.consentExpired"),
      detail: t("banking.page.status.since", { date: f.date(c.consentValidUntil) }),
    };
  if (c.linkedAccounts.length === 0) return { tone: "warn", text: t("banking.page.status.noAccounts") };
  return {
    tone: "ok",
    text: t("common.fields.active"),
    detail: c.lastSyncAt ? t("banking.page.status.lastSync", { date: f.dateTime(c.lastSyncAt) }) : t("banking.page.status.neverSynced"),
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** One schedule for every connection, in the server's timezone; unattended runs stop where a person would be needed. */
function ScheduleDialog({
  schedule,
  timeZone,
  onClose,
  onDone,
}: {
  schedule: BankingSettings["schedule"];
  timeZone: string;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const [enabled, setEnabled] = useState(schedule.enabled);
  const [times, setTimes] = useState<string[]>(schedule.times.length > 0 ? schedule.times : ["07:00"]);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [listError, setListError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const save = useAction(setSyncScheduleFn);
  const t = useT();

  async function submit() {
    const problems: Record<number, string> = {};
    times.forEach((time, i) => {
      if (!TIME.test(time)) problems[i] = t("banking.page.schedule.timeFormat");
    });
    setErrors(problems);
    setListError(enabled && times.length === 0 ? t("banking.page.schedule.timeRequired") : null);
    if (Object.keys(problems).length > 0 || (enabled && times.length === 0)) {
      focusFirstInvalid(form);
      return;
    }
    const result = await save.run({ data: { enabled, times } });
    if (!result.ok) return;
    onDone({
      tone: "ok",
      text: result.value.enabled ? t("banking.page.schedule.on", { times: result.value.times.join(", ") }) : t("banking.page.schedule.off"),
    });
  }

  return (
    <FormDialog
      title={t("banking.page.schedule.title")}
      variant="wide"
      onClose={onClose}
      onSubmit={submit}
      formRef={form}
      footer={<Footer busy={save.busy} label={t("common.save")} onClose={onClose} />}
    >
      {save.error && <Banner tone="danger">{save.error}</Banner>}
      <p className="muted measure">{t("banking.page.schedule.intro")}</p>
      <label className="checkbox">
        <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
        {t("banking.page.schedule.daily")}
      </label>
      <fieldset className="field" disabled={!enabled}>
        <legend>{t("banking.page.schedule.times")}</legend>
        <ul className="list schedule-times">
          {times.map((time, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity besides their position
            <li key={index}>
              <Field
                label={t("banking.page.schedule.time", { number: index + 1 })}
                hideLabel
                error={errors[index]}
                className="field-inline"
              >
                {(control) => (
                  <input
                    {...control}
                    type="time"
                    value={time}
                    required
                    onChange={(event) => {
                      const value = event.target.value;
                      setTimes((all) => all.map((time, i) => (i === index ? value : time)));
                      setErrors(({ [index]: _, ...rest }) => rest);
                    }}
                  />
                )}
              </Field>
              <button type="button" className="btn btn-sm" onClick={() => setTimes((all) => all.filter((_, i) => i !== index))}>
                {t("common.remove")}
                <span className="visually-hidden">
                  {t("banking.nameSuffix", { name: t("banking.page.schedule.time", { number: index + 1 }) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {listError && (
          <span className="field-error" role="alert">
            {listError}
          </span>
        )}
        <div>
          <button type="button" className="btn btn-sm" disabled={times.length >= 12} onClick={() => setTimes((all) => [...all, "12:00"])}>
            {t("banking.page.schedule.add")}
          </button>
        </div>
        <span className="field-hint">{t("banking.page.schedule.serverTime", { zone: timeZone })}</span>
      </fieldset>
      <ul className="muted small warning-list">
        <li>{t("banking.page.schedule.fintsNote")}</li>
        <li>{t("banking.page.schedule.ebNote")}</li>
        <li>{t("banking.page.schedule.unofficialNote")}</li>
      </ul>
    </FormDialog>
  );
}

/** The superuser's overview of every connection, with the same actions as the accounts page. */
function Connections({
  connections,
  schedule,
  onNotice,
}: {
  connections: Connection[];
  schedule: BankingSettings["schedule"];
  onNotice: (notice: Notice) => void;
}) {
  const { t, f } = useI18n();
  return (
    <section className="card" aria-labelledby="connections-title">
      <div className="card-head">
        <h2 id="connections-title">{t("banking.page.overviewTitle")}</h2>
      </div>
      <p className="muted small">{t("banking.page.overviewIntro")}</p>
      {connections.length === 0 ? (
        <p className="empty">{t("banking.page.empty")}</p>
      ) : (
        <ul className="list">
          {connections.map((c) => {
            const look = connectionStatus(c, t, f);
            const facts = [
              providerName(t, c.provider),
              t(`labels.visibility.${c.visibility}`),
              c.owner && t("banking.page.ownedBy", { owner: c.owner }),
              c.consentValidUntil && t("banking.page.consentUntil", { date: f.date(c.consentValidUntil) }),
              schedule.enabled && !c.skipSyncAll && t("banking.page.scheduledAt", { times: schedule.times.join(", ") }),
            ].filter(Boolean);
            return (
              <li key={c.id} className="list-row">
                <BankBadge label={"bankName" in c.target ? c.target.bankName || c.name : c.name} logo={connectionLogoUrl(c)} />
                <span className="list-main">
                  <span className="list-title">
                    {c.name}
                    <Status
                      tone={look.tone}
                      emphasis={look.tone === "danger" ? "urgent" : look.tone === "warn" ? "notice" : undefined}
                      inline
                      detail={look.detail}
                    >
                      {look.text}
                    </Status>
                    {c.skipSyncAll && <Tag>{t("banking.manualOnly")}</Tag>}
                  </span>
                  <span className="list-sub">{facts.join(" · ")}</span>
                  {c.linkedAccounts.length > 0 ? (
                    <span className="list-sub">
                      {c.linkedAccounts.map((a, i) => (
                        <span key={a.id}>
                          {i > 0 && ", "}
                          <Link to="/konten/$accountId" params={{ accountId: String(a.id) }}>
                            {a.name}
                          </Link>
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="list-sub">{t("banking.page.noAccountsLinked")}</span>
                  )}
                  {c.remoteAccounts
                    .filter((r) => r.coveredBy && !c.linkedAccounts.some((a) => a.remoteRef === r.ref))
                    .map((r) => (
                      <span key={r.ref} className="list-sub">
                        {coveredText(t, r)}
                      </span>
                    ))}
                </span>
                <span className="list-actions">
                  <ConnectionMenu connection={c} onNotice={onNotice} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
