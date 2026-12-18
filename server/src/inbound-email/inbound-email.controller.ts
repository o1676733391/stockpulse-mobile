import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentStore } from '../common/decorators/current-store.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  InboundEmailWebhookDto,
  SimulateInboundEmailDto,
  UpdateInboundEmailConfigDto,
} from './dto/inbound-email.dto';
import { InboundEmailService } from './inbound-email.service';

@ApiTags('Inbound Email')
@Controller('inbound-email')
export class InboundEmailController {
  constructor(private readonly inboundEmailService: InboundEmailService) {}

  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Public webhook endpoint for direct supplier invoice and delivery note emails (e.g. invoice@test2.com)',
  })
  @ApiResponse({
    status: 200,
    description: 'Supplier email ingested, normalized to Net, and delivery receipts auto-counted into inventory',
  })
  async receiveWebhook(
    @Body() dto: InboundEmailWebhookDto,
    @Headers('x-inbound-webhook-secret') webhookSecret?: string,
  ) {
    return this.inboundEmailService.processInboundWebhook(dto, webhookSecret);
  }

  @Get('config')
  @ApiBearerAuth('BearerAuth')
  @ApiHeader({ name: 'X-Store-Id', required: true })
  @Roles('admin', 'superadmin', 'manager', 'supervisor', 'staff', 'auditor')
  @ApiOperation({ summary: 'Get store direct supplier email address and auto-processing configuration' })
  async getConfig(@CurrentStore() storeId: string) {
    return this.inboundEmailService.getConfig(storeId);
  }

  @Patch('config')
  @ApiBearerAuth('BearerAuth')
  @ApiHeader({ name: 'X-Store-Id', required: true })
  @Roles('admin', 'superadmin', 'manager')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Configure store custom supplier inbound email address (e.g. invoice@test2.com)' })
  async updateConfig(
    @CurrentStore() storeId: string,
    @Body() dto: UpdateInboundEmailConfigDto,
  ) {
    return this.inboundEmailService.updateConfig(storeId, dto);
  }

  @Get('messages')
  @ApiBearerAuth('BearerAuth')
  @ApiHeader({ name: 'X-Store-Id', required: true })
  @Roles('admin', 'superadmin', 'manager', 'supervisor', 'staff', 'auditor')
  @ApiOperation({ summary: 'List supplier invoices and delivery notes received via direct email' })
  async listMessages(
    @CurrentStore() storeId: string,
    @Query('documentType') documentType?: 'supplier_invoice' | 'delivery_note',
  ) {
    const messages = await this.inboundEmailService.listMessages(storeId, documentType);
    return { data: messages, total: messages.length };
  }

  @Post('simulate')
  @ApiBearerAuth('BearerAuth')
  @ApiHeader({ name: 'X-Store-Id', required: true })
  @Roles('admin', 'superadmin', 'manager', 'supervisor')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Simulate receiving a supplier invoice or delivery note directly via email' })
  async simulateEmail(
    @CurrentStore() storeId: string,
    @Body() dto: SimulateInboundEmailDto,
  ) {
    return this.inboundEmailService.simulateInboundEmail(storeId, dto);
  }
}
