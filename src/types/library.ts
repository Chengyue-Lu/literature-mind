import type { MetricMatch } from "./zotero";

export interface ZoteroSearchResult {
  itemKey: string;
  itemType: string;
  title: string;
  creators: string;
  year: number | null;
  publicationTitle: string;
  impactFactor: MetricMatch | null;
  quartile: MetricMatch | null;
  collectionPaths: string[];
  pdfCount: number;
  localPaperId: string | null;
  inCurrentProject: boolean;
  otherProjectCount: number;
}

export interface ImportPaperInput {
  projectId: string;
  moduleIds: string[];
  itemKey: string;
  importance: number;
  projectRole: string;
}

export interface ImportedPaper {
  paperId: string;
  itemKey: string;
  title: string;
  createdGlobal: boolean;
  createdProjectMembership: boolean;
  attachmentCount: number;
  noteCount: number;
}

export interface PaperAttachment {
  id: string;
  paperId: string;
  title: string;
  filename: string;
  contentType: string;
  localPathAvailable: boolean;
  isPrimary: boolean;
}
