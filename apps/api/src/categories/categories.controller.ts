import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from "@nestjs/common";

import {
  categoryIdParamSchema,
  createCategoryRequestSchema,
  updateCategoryRequestSchema,
} from "./categories.schemas";
import { CategoriesService } from "./categories.service";

@Controller("categories")
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  listCategories() {
    return this.categoriesService.listCategories();
  }

  @Get(":categoryId")
  getCategory(@Param("categoryId") categoryId: string) {
    const parsed = categoryIdParamSchema.safeParse(categoryId);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CATEGORY_ID_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.categoriesService.getCategoryById(categoryId);
  }

  @Post()
  createCategory(@Body() body: unknown) {
    const parsed = createCategoryRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CATEGORY_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.categoriesService.createCategory(parsed.data);
  }

  @Patch(":categoryId")
  updateCategory(
    @Param("categoryId") categoryId: string,
    @Body() body: unknown,
  ) {
    const idParsed = categoryIdParamSchema.safeParse(categoryId);
    if (!idParsed.success) {
      throw new BadRequestException({
        code: "CATEGORY_ID_VALIDATION_ERROR",
        issues: idParsed.error.flatten(),
      });
    }

    const parsed = updateCategoryRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CATEGORY_UPDATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.categoriesService.updateCategory(categoryId, parsed.data);
  }

  @Delete(":categoryId")
  deactivateCategory(@Param("categoryId") categoryId: string) {
    const parsed = categoryIdParamSchema.safeParse(categoryId);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CATEGORY_ID_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.categoriesService.deactivateCategory(categoryId);
  }
}
