import { Module } from '@nestjs/common';
import { OAuthController } from './oauth.controller';
import { MdstoreModule } from '../mdstore/mdstore.module';
import { CreateLandingPageTool } from '../tools/create-landing-page.tool';
import { ImportProductFromLinkTool } from '../tools/import-product-from-link.tool';
import { ManageProductsTool } from '../tools/manage-products.tool';
import { ManageStoreTool } from '../tools/manage-store.tool';
import { SplitTestsTool } from '../tools/split-tests.tool';
import { ManageCategoriesTool } from '../tools/manage-categories.tool';
import { GenerateProductImagesTool } from '../tools/generate-product-images.tool';
import { ManageDomainsTool } from '../tools/manage-domains.tool';
import { StoreDesignTool } from '../tools/store-design.tool';
import { CodeThemeTool } from '../tools/code-theme.tool';
import { UploadsTool } from '../tools/uploads.tool';
import { AdminThemeDesignTool } from '../tools/admin-theme-design.tool';
import { ManageShippingTool } from '../tools/manage-shipping.tool';
import { AdminThemesTool } from '../tools/admin-themes.tool';
import { AdminLocationsTool } from '../tools/admin-locations.tool';
import { AdminBadWordsTool } from '../tools/admin-bad-words.tool';
import { AdminDemoStoresTool } from '../tools/admin-demo-stores.tool';
import { AdminProspectsTool } from '../tools/admin-prospects.tool';
import { CreateProductTool } from '../tools/create-product.tool';
import { CreateStoreTool } from '../tools/create-store.tool';
import { ListStoresTool } from '../tools/list-stores.tool';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';

@Module({
  imports: [MdstoreModule],
  controllers: [McpController, OAuthController],
  providers: [
    McpService,
    CreateProductTool,
    ListStoresTool,
    CreateStoreTool,
    CreateLandingPageTool,
    ImportProductFromLinkTool,
    ManageProductsTool,
    ManageStoreTool,
    SplitTestsTool,
    ManageCategoriesTool,
    GenerateProductImagesTool,
    ManageDomainsTool,
    StoreDesignTool,
    CodeThemeTool,
    UploadsTool,
    ManageShippingTool,
    AdminThemesTool,
    AdminLocationsTool,
    AdminBadWordsTool,
    AdminDemoStoresTool,
    AdminProspectsTool,
    AdminThemeDesignTool,
  ],
})
export class McpModule {}
