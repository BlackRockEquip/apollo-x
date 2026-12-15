import { redirect } from "next/navigation";
import { Check, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/LoginForm";
import { getRequestContext } from "@/lib/auth/session";
import { defaultTenantDestination } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

// 2026-12-15, user request: a new login screen that shows what the system does. The left side tells the story (the job flow, jobs inside a
// job, the modules, separate company data); the right side is still the sign-in card. Static content only: the job numbers below are
// made-up examples, not real jobs. Styles: .fxl-* in globals.css.
const STEPS = ["Received", "Stripping", "Quote", "Assembling", "Testing", "Delivered"];
const NOW_STEP = 3;
const JOBS = [
  { tag: "1178-1", status: "Completed", tone: "done", type: "Standard repair · Transmission", filled: 5, step: "Step 5 of 5" },
  { tag: "1178-2", status: "In progress", tone: "live", type: "Field service · Hydraulic pump", filled: 3, step: "Step 3 of 5" },
];
const TABS = ["Parts", "Outwork", "Testing", "Failure reports", "Photos & files", "Activity"];
const MODULES = ["Jobs & WIP", "Parts & pick slips", "Outwork", "PEX lifecycle", "Testing reports", "Failure reports", "Commissions", "Tech training"];

export default async function LoginPage() {
  const context = await getRequestContext();
  // 2026-10-01 — was hardcoded "/dashboard"; context here is the fully
  // resolved RequestContext (role defaults + any per-user overrides), so
  // this picks the same landing page a Mechanic would actually keep.
  if (context) redirect(context.companyId ? defaultTenantDestination(context.tenantPermissions, context.moduleAccess) : "/platform");
  return (
    <main className="login-page">
      <section className="login-story fxl">
        <div className="fxl-grid" aria-hidden="true" />
        <div className="fxl-brand">
          <div className="fxl-mark">FX</div>
          {/* 2026-09-22, user request: the shared login page carries no one customer's name. */}
          <div className="fxl-wordmark">FLO X INTEGRATIONS</div>
        </div>

        <div className="fxl-intro">
          <p className="fxl-eyebrow">WORKSHOP · FIELD SERVICE · PARTS · PEX</p>
          <h1>Every job. Every part. <span>One connected flow.</span></h1>
          <p className="fxl-lede">Track work from receiving to delivery, with the parts, outwork, testing and paperwork that belong to each job kept right beside it.</p>
        </div>

        <div className="fxl-card fxl-flow">
          <div className="fxl-card-head">
            <strong>Where the jobs are</strong>
            <span>Click a step to move a job straight there</span>
          </div>
          <div className="fxl-steps">
            <div className="fxl-line" aria-hidden="true">
              <i className="fxl-line-done" />
              <i className="fxl-line-shimmer" />
            </div>
            <ol>
              {STEPS.map((name, index) => {
                const state = index < NOW_STEP ? "done" : index === NOW_STEP ? "now" : "todo";
                return (
                  <li key={name} className={`fxl-step is-${state}`}>
                    <span className="fxl-dot">{state === "done" ? <Check size={15} strokeWidth={3.4} aria-hidden="true" /> : state === "now" ? "3" : null}</span>
                    <span className="fxl-step-name">{name}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="fxl-jobs">
          {JOBS.map((job) => (
            <div key={job.tag} className="fxl-card fxl-job">
              <div className="fxl-job-top">
                <strong>{job.tag}</strong>
                <span className={`fxl-pill is-${job.tone}`}>{job.status}</span>
              </div>
              <p>{job.type}</p>
              <div className={`fxl-segs is-${job.tone}`} aria-hidden="true">
                {[0, 1, 2, 3, 4].map((n) => <i key={n} className={n < job.filled ? "on" : ""} />)}
              </div>
              <small>{job.step}</small>
            </div>
          ))}
          <div className="fxl-card fxl-inside">
            <strong>Jobs inside a job</strong>
            <p>Each one has its own steps, quote, invoice and tabs:</p>
            <div className="fxl-tabs">{TABS.map((tab) => <span key={tab}>{tab}</span>)}</div>
          </div>
        </div>

        <div className="fxl-foot">
          <div className="fxl-modules">{MODULES.map((module) => <span key={module}><i aria-hidden="true" />{module}</span>)}</div>
          <p className="fxl-secure"><ShieldCheck size={15} aria-hidden="true" /> One platform, many workshops. Each company&apos;s data is kept completely separate.</p>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <p className="eyebrow">Flo X Integrations</p>
          <h2>Welcome back</h2>
          <p className="muted">Sign in with your company account.</p>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
