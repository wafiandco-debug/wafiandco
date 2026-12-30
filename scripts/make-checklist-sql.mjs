// Writes supabase/task-manager-2.sql: the client list, sub-groups and the
// starter checklists. Edit the lists here and run: node scripts/make-checklist-sql.mjs
import { writeFileSync } from "node:fs";

const lists = [];
const add = (path, name, ...items) => lists.push({ path: path.split("/"), name, items });

// ---------- ROC ----------
add("ROC/Registrations/Company", "Company incorporation",
  "Confirm type of company, share capital and main objects",
  "Check availability of the proposed name (SPICe+ Part A)",
  "Collect KYC documents of directors and subscribers",
  "Obtain digital signatures",
  "Collect registered office proof and owner's NOC",
  "Draft e-MoA and e-AoA",
  "Obtain director consents and declarations (DIR-2, INC-9)",
  "File SPICe+ Part B with AGILE-PRO-S",
  "Send certificate of incorporation, PAN and TAN to client",
  "Open bank account and receive subscription money",
  "File declaration for commencement of business (INC-20A)",
  "Appoint the first auditor");
add("ROC/Registrations/LLP", "LLP registration",
  "Confirm partners, designated partners and contribution",
  "Reserve the name (RUN-LLP)",
  "Collect KYC documents and digital signatures",
  "Collect registered office proof and owner's NOC",
  "Obtain consent of partners",
  "File FiLLiP",
  "Send certificate, PAN and TAN to client",
  "Draft, stamp and sign the LLP agreement",
  "File the LLP agreement (Form 3)",
  "Open bank account");
add("ROC/Registrations/Partnership", "Partnership firm registration",
  "Finalise firm name, partners, capital and profit sharing ratio",
  "Draft the partnership deed",
  "Pay stamp duty and get the deed signed and attested",
  "Apply for PAN of the firm",
  "Apply to the Registrar of Firms with the deed and proofs",
  "Obtain the registration certificate",
  "Open bank account");
add("ROC/Registrations/Trust", "Trust registration",
  "Finalise objects, trustees and trust property",
  "Draft the trust deed",
  "Pay stamp duty and execute the deed",
  "Register the deed with the Sub-Registrar",
  "Apply for PAN of the trust",
  "Open bank account",
  "Apply for income-tax registration and donation approval, if required");

const filing = (path, name, ...items) =>
  add(path, name, "Collect the required information and documents", ...items,
    "Get manager review", "Obtain client approval and digital signature",
    "File on the MCA portal and save the challan");

filing("ROC/Filings/Company", "AOC-4 (financial statements)",
  "Obtain signed financial statements, audit report and Board's report", "Confirm the AGM date");
filing("ROC/Filings/Company", "MGT-7 / MGT-7A (annual return)",
  "Update shareholding, directors and meeting details", "Confirm the AGM date");
filing("ROC/Filings/Company", "ADT-1 (auditor appointment)",
  "Obtain auditor's consent and eligibility certificate", "Obtain the appointment resolution");
filing("ROC/Filings/Company", "DPT-3 (return of deposits)",
  "Prepare the list of loans and amounts received", "Obtain the auditor's certificate, if required");
filing("ROC/Filings/Company", "MSME-1 (dues to MSME suppliers)",
  "List MSME suppliers with payments outstanding beyond the limit");
filing("ROC/Filings/Company", "DIR-3 KYC (directors)",
  "Check which directors are due for KYC", "Verify mobile number and email of each director");
filing("ROC/Filings/Company", "MGT-14 (filing of resolutions)",
  "Obtain certified copy of the resolution and explanatory statement");

filing("ROC/Filings/LLP", "Form 11 (annual return)",
  "Update partner and contribution details");
filing("ROC/Filings/LLP", "Form 8 (statement of account and solvency)",
  "Finalise accounts of the LLP", "Check whether audit is applicable");
filing("ROC/Filings/LLP", "DIR-3 KYC (designated partners)",
  "Check which designated partners are due for KYC", "Verify mobile number and email of each");

const change = (path, name, ...items) =>
  add(path, name, "Confirm the change and its effective date", ...items,
    "Get manager review", "Obtain client approval and digital signature",
    "File on the MCA portal and save the challan", "Update statutory registers and client records");

change("ROC/Amendments/Company", "Change in directors (DIR-12)",
  "Check DIN and KYC of the incoming director", "Obtain consent or resignation letter", "Prepare Board and members' resolutions");
change("ROC/Amendments/Company", "Change of registered office (INC-22)",
  "Collect new address proof and owner's NOC", "Prepare the resolution");
change("ROC/Amendments/Company", "Increase in authorised capital (SH-7)",
  "Check the Articles permit the increase", "Pass members' resolution and file MGT-14 if required", "Work out fee and stamp duty");
change("ROC/Amendments/Company", "Allotment of shares (PAS-3)",
  "Check offer documents and receipt of money in bank", "Obtain valuation report, if required", "Pass allotment resolution", "Issue share certificates");
change("ROC/Amendments/Company", "Share transfer (SH-4)",
  "Collect the signed and stamped transfer form and share certificate", "Pass Board resolution", "Endorse the certificate");
change("ROC/Amendments/Company", "Change of name (INC-24)",
  "Reserve the new name", "Pass special resolution and file MGT-14", "Obtain the new certificate of incorporation");
change("ROC/Amendments/Company", "Change in MoA or AoA (MGT-14)",
  "Draft the altered clauses", "Pass special resolution");
change("ROC/Amendments/Company", "Charge creation or modification (CHG-1)",
  "Obtain loan and security documents", "Obtain the lender's signature");
change("ROC/Amendments/Company", "Satisfaction of charge (CHG-4)",
  "Obtain no-dues letter from the lender");
change("ROC/Amendments/Company", "Auditor resignation (ADT-3)",
  "Obtain resignation letter with reasons", "Plan appointment to fill the vacancy");

change("ROC/Amendments/LLP", "Change in partners (Form 4 and Form 3)",
  "Obtain consent or resignation letter", "Sign the supplementary LLP agreement", "File Form 4 and Form 3");
change("ROC/Amendments/LLP", "Change in LLP agreement (Form 3)",
  "Draft, stamp and sign the supplementary agreement");
change("ROC/Amendments/LLP", "Change of registered office (Form 15)",
  "Collect new address proof and owner's NOC", "Obtain consent of partners");
change("ROC/Amendments/LLP", "Change of name (Form 5)",
  "Reserve the new name", "Sign the supplementary LLP agreement");

// ---------- GST ----------
add("GST/Registration", "New GST registration",
  "Collect PAN, Aadhaar and photo of proprietor, partners or directors",
  "Collect proof of constitution and authorisation letter",
  "Collect address proof of the place of business",
  "Collect bank account details",
  "Prepare and submit the application (REG-01)",
  "Complete Aadhaar authentication",
  "Reply to any query from the department",
  "Send registration certificate to client and record the GSTIN");
add("GST/Returns", "GSTR-1",
  "Collect sales register, credit notes and debit notes",
  "Check invoice series and document summary",
  "Verify customer GSTINs and place of supply",
  "Check HSN summary",
  "Reconcile with e-invoices and e-way bills",
  "Get manager review",
  "File and save the acknowledgement");
add("GST/Returns", "GSTR-3B",
  "Confirm GSTR-1 is filed",
  "Reconcile GSTR-2B with the purchase register",
  "Identify reverse charge and ineligible credit",
  "Compute tax payable",
  "Get client approval and payment",
  "File and save the acknowledgement");
add("GST/Returns", "CMP-08 (composition statement)",
  "Collect turnover and reverse charge purchases", "Compute tax payable",
  "Get client approval and payment", "File and save the acknowledgement");
add("GST/Returns", "GSTR-4 (composition annual return)",
  "Reconcile turnover with quarterly statements", "Collect inward supply details",
  "Get manager review", "File and save the acknowledgement");
add("GST/Returns", "GSTR-9 (annual return)",
  "Reconcile books with GSTR-1 and GSTR-3B",
  "Reconcile input tax credit with GSTR-2B",
  "Prepare HSN summary",
  "Work out any additional liability",
  "Get manager review and client approval",
  "File and save the acknowledgement");
add("GST/Returns", "GSTR-9C (reconciliation statement)",
  "Obtain audited financial statements",
  "Reconcile turnover, tax paid and input tax credit",
  "Explain the differences",
  "Get manager review and client approval",
  "File and save the acknowledgement");
add("GST/Amendments", "Amendment of registration",
  "Confirm whether it is a core or non-core change", "Collect supporting documents",
  "Submit the amendment application", "Reply to any query", "Save the approved order");
add("GST/Amendments", "Cancellation of registration",
  "Confirm reason and date of cancellation", "Work out tax on stock and capital goods",
  "File all pending returns", "Submit the cancellation application", "File the final return (GSTR-10)");
add("GST/Amendments", "Revocation of cancellation",
  "Study the cancellation order", "File pending returns and pay dues",
  "Submit the revocation application", "Follow up until restored");
add("GST/Other services", "Letter of Undertaking (RFD-11)",
  "Check eligibility", "Collect witness details and earlier LUT", "File and save the acknowledgement");
add("GST/Other services", "Refund application (RFD-01)",
  "Identify the type of refund and period", "Collect invoices, bank realisation and statements",
  "Prepare the computation", "Get manager review", "File and follow up");
add("GST/Other services", "Reply to GST notice",
  "Record the notice date and reply due date", "Collect the related records",
  "Draft the reply", "Get manager review and client approval", "Submit and save the acknowledgement");

// ---------- Income Tax ----------
add("Income Tax/Returns", "ITR: Individual or HUF",
  "Confirm portal access",
  "Download AIS, TIS and tax credit statement",
  "Collect salary certificate, bank statements and investment proofs",
  "Collect capital gain and other income details",
  "Prepare the computation and compare the tax regimes",
  "Get client approval",
  "Pay self-assessment tax",
  "File and e-verify the return",
  "Send acknowledgement to client");
const itr = (name, ...extra) => add("Income Tax/Returns", name,
  "Obtain finalised financial statements",
  "Download AIS and tax credit statement",
  "Check TDS, advance tax and disallowances",
  ...extra,
  "Prepare the computation",
  "Get manager review and client approval",
  "Pay self-assessment tax",
  "File and verify the return",
  "Send acknowledgement to client");
itr("ITR: Partnership firm or LLP", "Check partners' salary and interest limits");
itr("ITR: Company", "Check minimum alternate tax and brought forward losses");
itr("ITR: Trust", "Check application of income and required audit reports");
add("Income Tax/TDS", "TDS monthly payment",
  "Collect the list of payments and deductions", "Check rates and PAN of deductees",
  "Prepare challan", "Confirm payment and save the challan");
add("Income Tax/TDS", "TDS quarterly return",
  "Match challans with deductions", "Validate PAN of deductees", "Prepare and validate the return",
  "File and save the acknowledgement", "Issue TDS certificates");
add("Income Tax/Other services", "Advance tax working",
  "Collect estimated income for the year", "Compute instalment after TDS",
  "Inform client and get payment", "Save the challan");
add("Income Tax/Other services", "PAN or TAN application",
  "Collect identity and address documents", "Submit the application", "Record the number in client file");
add("Income Tax/Other services", "Reply to income tax notice",
  "Record the notice date and reply due date", "Collect the related records",
  "Draft the reply", "Get manager review and client approval", "Submit and save the acknowledgement");

// ---------- Audit ----------
const audit = (name, ...specific) => add("Audit", name,
  "Confirm appointment and issue the engagement letter",
  "Check independence and eligibility",
  "Obtain trial balance, ledgers and financial statements",
  "Verify opening balances",
  "Verify transactions and supporting vouchers",
  ...specific,
  "Obtain management representation letter",
  "Partner review",
  "Sign the report and generate UDIN");
audit("Statutory audit: Company", "Communicate with the previous auditor, if new appointment",
  "Obtain balance confirmations", "Verify fixed assets and inventory", "Check statutory dues and Companies Act compliance", "Prepare CARO report, if applicable");
audit("Statutory audit: LLP", "Check LLP agreement terms and partners' accounts");
audit("Tax audit", "Check turnover limit and applicability", "Verify disallowances and required particulars", "Upload the tax audit report");
audit("Trust audit", "Check application of income towards objects", "Verify donations and receipts");
add("Audit", "Internal audit",
  "Agree the scope and period", "Understand processes and controls", "Test transactions",
  "Discuss observations with management", "Issue the report");

// ---------- Accounting ----------
add("Accounting", "Monthly bookkeeping",
  "Collect bills, bank statements and vouchers", "Enter purchases, sales, receipts and payments",
  "Reconcile bank accounts", "Check ledgers and suspense entries", "Send monthly summary to client");
add("Accounting", "Payroll processing",
  "Collect attendance and salary changes", "Compute salary and deductions",
  "Get client approval", "Issue payslips", "Pay statutory deductions");
add("Accounting", "MIS report",
  "Close the books for the period", "Prepare profit and loss and cash flow summary",
  "Note the major variances", "Get manager review and send to client");
add("Accounting", "Year-end closing",
  "Reconcile bank, debtors and creditors", "Verify stock and fixed assets", "Pass depreciation and provisions",
  "Reconcile GST and TDS balances", "Finalise the financial statements");

// ---------- Startup Services ----------
add("Startup Services", "DPIIT recognition",
  "Check eligibility: entity type, age and turnover", "Collect incorporation certificate and PAN",
  "Prepare the write-up on innovation or scalability", "Get founder approval",
  "Submit the application on the Startup India portal", "Reply to any query", "Send the recognition certificate to client");
add("Startup Services", "Startup tax exemption (Section 140)",
  "Confirm DPIIT recognition and eligibility", "Collect financial statements and returns",
  "Prepare the pitch deck and supporting write-up", "Submit the application", "Follow up with the board");
add("Startup Services", "Fundraising readiness review",
  "Check company records and statutory filings", "Check cap table and share documents",
  "Review financial statements and projections", "List gaps and fixes", "Share the report with the founder");

const q = (s) => `'${s.replace(/'/g, "''")}'`;
const calls = lists
  .map((l) => `select pg_temp.seed_checklist(array[${l.path.map(q).join(", ")}], ${q(l.name)}, array[\n  ${l.items.map(q).join(",\n  ")}]);`)
  .join("\n");

writeFileSync("supabase/task-manager-2.sql", `-- Client list, sub-groups and starter checklists. Run once in the Supabase
-- dashboard after task-manager.sql: SQL Editor -> New query -> paste -> Run.
-- It deletes no data, and running it again adds nothing twice (a starter
-- checklist you deleted or renamed would come back).
-- Generated by scripts/make-checklist-sql.mjs.

create table if not exists public.clients (
  client_code  text primary key,
  name         text not null,
  constitution text not null default '',
  joined_year  int,
  created_at   timestamptz not null default now()
);
create index if not exists clients_name_idx on public.clients (name);
alter table public.clients enable row level security;
revoke all on public.clients from anon, authenticated;

alter table public.tasks add column if not exists client_code text
  references public.clients (client_code) on update cascade on delete set null;
alter table public.task_series add column if not exists client_code text
  references public.clients (client_code) on update cascade on delete set null;
create index if not exists tasks_client_idx on public.tasks (client_code);

-- Sub-groups: a group can sit inside another, and names repeat across parents.
alter table public.task_groups add column if not exists parent_id uuid
  references public.task_groups (id) on delete cascade;
alter table public.task_groups drop constraint if exists task_groups_name_key;
create unique index if not exists task_groups_sibling_name_idx on public.task_groups
  (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create or replace function pg_temp.seed_checklist(path text[], checklist text, items text[])
returns void language plpgsql as $$
declare
  parent uuid := null;
  found uuid;
  part text;
begin
  foreach part in array path loop
    select id into found from public.task_groups
      where parent_id is not distinct from parent and lower(name) = lower(part);
    if found is null then
      insert into public.task_groups (name, parent_id, created_at)
        values (part, parent, clock_timestamp()) returning id into found;
    end if;
    parent := found;
  end loop;
  insert into public.checklist_presets (group_id, name, items, created_at)
    values (parent, checklist, to_jsonb(items), clock_timestamp())
    on conflict (group_id, name) do nothing;
end $$;

${calls}
`);
console.log(`${lists.length} checklists, ${new Set(lists.map((l) => l.path.join("/"))).size} folders`);
