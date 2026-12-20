import React from 'react';
import {
  CommandOrbit,
  InteractiveRocCurve,
  ModelTrustPanel,
  PipelineCircuit,
  PlaybookKanban,
  RadialDrivers,
  SurvivalRiver,
  TickerRibbon,
  WorkspaceActivationStepper,
} from '../components/atlas';

export const DesignShowcasePage: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] p-6 sm:p-10">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-default)] pb-6">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--brand-purple)]">
              KAIRON DESIGN SYSTEM · /DESIGN
            </span>
            <h1 className="mt-1 font-serif text-4xl font-black tracking-tight">
              The Retention <span className="italic text-[var(--brand-purple)]">Atlas</span> Components
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Locked Page 1 hues (Forest Pine, Warm Cream Sand, Electric Purple) with fluid tabular typography and reduced-motion support.
            </p>
          </div>
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-foreground)]"
            >
              Back to Workspace
            </button>
          ) : null}
        </header>

        <TickerRibbon
          items={[
            { label: 'Model Accuracy (AUC)', value: '84.0%', badge: 'Verified', detail: 'Held-out validation split' },
            { label: 'Schema Alias Engine', value: '12 Features', badge: 'Pandera Gate', detail: 'Auto-maps CRM & billing headers' },
            { label: 'Local Attribution', value: 'TreeSHAP', badge: 'Per-Account', detail: 'Directional factor breakdown' },
            { label: 'Portfolio State', value: '0 Accounts', badge: 'Private SQLite', detail: 'Zero placeholder data preloaded' },
          ]}
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <CommandOrbit
              accounts={[
                { customer_id: 'NW-409', company_name: 'Northwind AI', churn_probability: 0.72, risk_tier: 'Critical', monthly_charges: 890, top_driver: 'Month-to-Month' },
                { customer_id: 'AC-102', company_name: 'Acme Cloud', churn_probability: 0.34, risk_tier: 'High', monthly_charges: 540, top_driver: 'Support Tickets' },
                { customer_id: 'VL-211', company_name: 'Veloce Data', churn_probability: 0.08, risk_tier: 'Low', monthly_charges: 320, top_driver: 'Two-Year Term' },
              ]}
            />
          </div>
          <div className="space-y-6 lg:col-span-7">
            <ModelTrustPanel aucPercent={84.0} onScoreProfile={() => {}} onOpenFairness={() => {}} />
            <InteractiveRocCurve rocAuc={0.84} prAuc={0.651} initialCutoff={9} />
          </div>
        </div>

        <PipelineCircuit active />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <RadialDrivers />
          <WorkspaceActivationStepper
            title="Upload your business CSV to populate priority accounts"
            description="No synthetic or demo customer rows exist in your vault. Import any CRM or billing export to score risk, compute TreeSHAP drivers, and populate this intervention table."
            onUploadCsv={() => {}}
            onDownloadTemplate={() => {}}
            onScoreSingle={() => {}}
          />
        </div>

        <SurvivalRiver onSimulateWhatIf={() => {}} />

        <PlaybookKanban
          items={[
            {
              id: 'wf-1',
              customer_id: 'NW-409',
              company_name: 'Northwind AI',
              action_title: 'Annual contract conversion offer with QBR',
              owner: 'Jal Patel',
              sla: '24h SLA',
              status: 'open',
              risk_tier: 'Critical',
            },
          ]}
        />
      </div>
    </div>
  );
};
