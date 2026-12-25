// Hand-written mirrors of backend/models/schemas.py - keep both in sync.

export type StepStatus = "pending" | "in_progress" | "completed" | "failed" | "waiting_for_approval";
export type RunStatus = "running" | "waiting" | "completed" | "failed" | "rejected" | "stopped";
export type Browser = "chromium" | "firefox" | "webkit";

export interface Project {
  id: string;
  name: string;
  owner_id: string;
  owner_email: string;
  repo_url: string;
  branch: string;
  app_url: string;
  requirements_text: string;
  member_emails: string[];
  has_token: boolean;
  repo_private: boolean;
  suite_file_count: number;
  created_at: string;
}

export interface ProjectIn {
  name: string;
  repo_url?: string;
  branch?: string;
  app_url?: string;
  requirements_text?: string;
  member_emails?: string[];
  github_token?: string | null;
}

export interface ProjectPatch extends Partial<ProjectIn> {
  clear_token?: boolean;
}

export interface Step {
  key: string;
  title: string;
  kind: "agent" | "gate";
  agent: number;
  description: string;
  status: StepStatus;
  summary: string;
  error: string;
  started_at: string | null;
  finished_at: string | null;
}

// Agent outputs are flexible JSON produced by the AI; the fields we read are typed below.
export interface Requirement {
  id: string;
  title: string;
  description: string;
  acceptance_criteria: string[];
  business_rules: string[];
  priority: string;
  risk: string;
}
export interface Scenario {
  id: string;
  title: string;
  type: string;
  requirement_ids: string[];
  technique: string;
  priority: string;
}
export interface TestCase {
  id: string;
  scenario_id: string;
  requirement_ids: string[];
  title: string;
  type: string;
  priority: string;
  preconditions: string[];
  steps: string[];
  test_data: Record<string, unknown>;
  expected_result: string;
  automatable: boolean;
}
export interface Metric {
  label: string;
  measured: boolean;
  value: number | null;
  display: string;
  covered?: number;
  total?: number;
  note: string;
}
export interface SuiteFile {
  path: string;
  content: string;
}
export interface Mapping {
  test_case_id: string;
  status: "mapped" | "unresolved";
  spec_file?: string;
  page_url?: string;
  reason?: string;
}
export interface TestResult {
  title: string;
  file: string;
  line: number;
  browser: string;
  status: "passed" | "failed" | "skipped";
  duration_ms: number;
  error: string;
  stack: string;
  screenshot: string;
  evidence: { name: string; path: string; type: string }[];
  test_case_id: string;
  before?: string;
}
export interface ExecutionOutput {
  browsers: string[];
  summary: { total: number; passed: number; failed: number; skipped: number; duration_ms: number };
  tests: TestResult[];
  errors: string[];
  log: string;
  skipped?: boolean;
  fixed_count?: number;
  still_failing?: number;
}
export interface Analysis {
  test_title: string;
  browser: string;
  category: string;
  confidence: number;
  root_cause: string;
  evidence: string;
}
export interface Fix {
  id: string;
  file: string;
  description: string;
  related_tests: string[];
  new_content: string;
  diff: string;
  applied: boolean;
}
export interface AppDefect {
  title: string;
  description: string;
  suspected_location: string;
  suggested_change: string;
  severity: string;
}
export interface CrawlPage {
  url: string;
  title?: string;
  error?: string;
  elements: { role: string; name: string; locator: string | null; tag: string }[];
}

export interface Outputs {
  discovery?: {
    architecture_summary?: string;
    tech_stack?: string[];
    frontend?: string[];
    backend?: string[];
    apis?: { method: string; path: string; purpose: string }[];
    data_models?: string[];
    configurations?: string[];
    dependencies?: string[];
    existing_tests?: string[];
    business_workflows?: { name: string; description: string; pages?: string[] | string }[];
    risk_areas?: string[];
    repo?: { connected: boolean; file_count?: number; files_read?: string[]; latest_changed_files?: string[] };
    crawl?: { pages: CrawlPage[]; error?: string };
  };
  requirements?: { requirements?: Requirement[]; gaps?: { issue: string; suggestion: string }[]; assumptions?: string[] };
  planning?: {
    objective?: string;
    scope_in?: string[];
    scope_out?: string[];
    test_types?: { type: string; approach: string; requirement_ids?: string[] }[];
    techniques?: { technique: string; where: string }[];
    environments?: string[];
    entry_criteria?: string[];
    exit_criteria?: string[];
    risks?: { risk: string; mitigation: string }[];
  };
  scenarios?: { scenarios?: Scenario[] };
  testcases?: { test_cases?: TestCase[] };
  coverage?: {
    metrics?: Record<string, Metric>;
    missing_scenarios?: { requirement_id: string; description: string; technique: string }[];
    missing_combinations?: string[];
    untested_functionalities?: string[];
    risk_notes?: string[];
  };
  automation?: { files: SuiteFile[]; changed: { path: string; kind: string; action: string }[]; mappings: Mapping[] };
  execution?: ExecutionOutput;
  failure_analysis?: { skipped?: boolean; analyses?: Analysis[] };
  autofix?: { skipped?: boolean; fixes?: Fix[]; app_defects?: AppDefect[] };
  validation?: ExecutionOutput;
  reporting?: {
    executive_summary?: string;
    quality_assessment?: { score: number; rating: string; rationale: string };
    key_risks?: string[];
    recommendations?: string[];
    metrics?: Record<string, Metric>;
  };
}

export interface Run {
  id: string;
  project_id: string;
  status: RunStatus;
  created_at: string;
  finished_at: string | null;
  created_by: string;
  browsers: string[];
  steps: Step[];
  outputs: Outputs;
  feedback: Record<string, string>;
}

export interface RunSummary {
  id: string;
  status: string;
  created_at: string;
  created_by: string;
  passed: number;
  failed: number;
  total: number;
}

export interface DecisionIn {
  decision: "approve" | "reject" | "request_changes";
  comment: string;
  browsers?: Browser[];
  fix_ids?: string[];
}

export interface AuditEntry {
  id: string;
  run_id: string;
  actor: string;
  action: string;
  detail: string;
  at: string;
}

export interface AgentLog {
  agent: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  duration_ms: number;
  at: string;
}

export interface Me {
  user_id: string;
  email: string;
  name: string;
  role: "admin" | "qa_engineer" | "viewer";
}

export interface SystemStatus {
  ai_configured: boolean;
  openai_model: string;
  browsers: Record<string, boolean>;
  github_api: boolean;
}

export interface Sample {
  key: string;
  name: string;
  description: string;
  repo_url: string;
  branch: string;
  app_url: string;
  requirements_text: string;
}

export interface RepoInfo {
  full_name: string;
  private: boolean;
  default_branch: string;
  description: string;
  language: string;
  stars: number;
  html_url: string;
}

export interface RepoOverview {
  info: RepoInfo;
  branch: string;
  branches: string[];
  commits: { sha: string; message: string; author: string; date: string }[];
  pulls: { number: number; title: string; state: string; user: string; updated_at: string }[];
  file_count: number;
  files: string[];
  important_files: string[];
}

export interface ChangedFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string;
}

export interface UserRow {
  user_id: string;
  email: string;
  name: string;
  role: string;
}
