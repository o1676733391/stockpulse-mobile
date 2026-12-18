import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class InboundEmailAttachmentDto {
  @ApiProperty({ example: 'Lieferschein_88492.pdf' })
  @IsString()
  filename!: string;

  @ApiProperty({ example: 'application/pdf' })
  @IsString()
  contentType!: string;

  @ApiPropertyOptional({ description: 'Base64-encoded attachment payload' })
  @IsOptional()
  @IsString()
  contentBase64?: string;
}

export class InboundEmailWebhookDto {
  @ApiPropertyOptional({ example: 'invoice@test2.com', description: 'Recipient address' })
  @IsOptional()
  @IsString()
  to?: string;

  @ApiPropertyOptional({ example: 'invoice@test2.com', description: 'Mailgun/SendGrid recipient alias' })
  @IsOptional()
  @IsString()
  recipient?: string;

  @ApiPropertyOptional({ example: 'billing@metro-foods.de', description: 'Supplier sender address' })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({ example: 'billing@metro-foods.de', description: 'Sender alias' })
  @IsOptional()
  @IsString()
  sender?: string;

  @ApiPropertyOptional({ example: 'Lieferschein #LS-2026-88492 - Metro Foods' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  subject?: string;

  @ApiPropertyOptional({ description: 'Plain text email body' })
  @IsOptional()
  @IsString()
  text?: string;

  @ApiPropertyOptional({ description: 'Mailgun plain text body alias' })
  @IsOptional()
  @IsString()
  bodyPlain?: string;

  @ApiPropertyOptional({ description: 'Optional HTML body' })
  @IsOptional()
  @IsString()
  html?: string;

  @ApiPropertyOptional({ description: 'Optional explicit store UUID override' })
  @IsOptional()
  @IsString()
  storeId?: string;

  @ApiPropertyOptional({ type: () => [InboundEmailAttachmentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InboundEmailAttachmentDto)
  attachments?: InboundEmailAttachmentDto[];
}

export class UpdateInboundEmailConfigDto {
  @ApiPropertyOptional({
    example: 'invoice@test2.com',
    description: 'Dedicated supplier inbound email address routed directly into the app',
  })
  @IsOptional()
  @IsEmail({}, { message: 'Please provide a valid inbound email address (e.g. invoice@test2.com)' })
  inboundEmail?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  autoCountDeliveryReceipts?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  alwaysUseNetAmount?: boolean;

  @ApiPropertyOptional({ example: 7 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(35)
  defaultVatRate?: number;

  @ApiPropertyOptional({ example: ['billing@metro-foods.de', '@transgourmet.de'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedSenders?: string[];
}

export class SimulateInboundEmailDto {
  @ApiProperty({ enum: ['supplier_invoice', 'delivery_note'], example: 'delivery_note' })
  @IsEnum(['supplier_invoice', 'delivery_note'])
  documentType!: 'supplier_invoice' | 'delivery_note';

  @ApiPropertyOptional({ example: 'orders@metro-foods.de' })
  @IsOptional()
  @IsString()
  senderEmail?: string;

  @ApiPropertyOptional({ example: 'Metro Foods GmbH' })
  @IsOptional()
  @IsString()
  supplierName?: string;

  @ApiPropertyOptional({ example: 'invoice@test2.com' })
  @IsOptional()
  @IsString()
  recipientEmail?: string;

  @ApiPropertyOptional({ example: 'Lieferschein #LS-2026-9012 (Brutto inkl. 7% MwSt)' })
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiPropertyOptional({ enum: ['net', 'gross'], example: 'gross' })
  @IsOptional()
  @IsEnum(['net', 'gross'])
  amountBasis?: 'net' | 'gross';

  @ApiPropertyOptional({ example: 7 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(35)
  vatRate?: number;
}
