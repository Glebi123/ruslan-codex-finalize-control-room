export type CompletionItemInput = {
  title: string;
  priceAmount: number;
  warrantyDays: number;
};

export type GenerateOrderDocumentsRequest = {
  orderNumber: string;
  clientName: string;
  specialistName: string;
  address: string;
  completedAt: string;
  items: CompletionItemInput[];
};

export type StorageUploadRequest = {
  fileName: string;
  contentBase64: string;
  mimeType: string;
};

export type DocumentTemplateSummary = {
  id: string;
  templateName: string;
  documentType: string;
  bodyHtml: string;
  variables: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CreateDocumentTemplateRequest = {
  templateName: string;
  documentType: string;
  bodyHtml: string;
  variables?: string[];
  isActive?: boolean;
};

export type UpdateDocumentTemplateRequest =
  Partial<CreateDocumentTemplateRequest>;
