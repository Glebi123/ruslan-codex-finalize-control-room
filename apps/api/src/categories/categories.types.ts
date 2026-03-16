export type CategoryKind = "service" | "product";

export type CategorySummary = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  kind: CategoryKind;
  isActive: boolean;
  qualifierConfig: Record<string, unknown>;
};

export type CreateCategoryRequest = {
  parentId?: string;
  name: string;
  slug: string;
  kind: CategoryKind;
  isActive?: boolean;
  qualifierConfig?: Record<string, unknown>;
};

export type UpdateCategoryRequest = Partial<CreateCategoryRequest>;
