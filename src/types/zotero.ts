export interface ConnectionReport {
  connected: boolean;
  endpoint: string;
  sampleCount: number;
  message: string;
}

export interface MetricMatch {
  label: string;
  value: string;
}

export interface ProbeChild {
  itemKey: string;
  itemType: string;
  title: string;
  contentType: string;
  linkMode: string;
  filename: string;
  localPathState: string;
  notePreview: string;
  rawFieldNames: string[];
}

export interface ProbePaper {
  itemKey: string;
  version: number | null;
  itemType: string;
  title: string;
  creators: string;
  year: number | null;
  publicationTitle: string;
  extraRaw: string;
  impactFactor: MetricMatch | null;
  quartile: MetricMatch | null;
  collectionPaths: string[];
  children: ProbeChild[];
  pdfCount: number;
  noteCount: number;
  rawFieldNames: string[];
}

export interface ProbeReport {
  connection: ConnectionReport;
  papers: ProbePaper[];
  collectionCount: number;
  warnings: string[];
}

export interface FtsProbeResult {
  available: boolean;
  tokenizer: string;
  query: string;
  matchedText: string;
  elapsedMicros: number;
}

