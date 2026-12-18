import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { OcrModule } from '../ocr/ocr.module';
import { InboundEmailController } from './inbound-email.controller';
import { InboundEmailService } from './inbound-email.service';

@Module({
  imports: [DatabaseModule, OcrModule],
  controllers: [InboundEmailController],
  providers: [InboundEmailService],
  exports: [InboundEmailService],
})
export class InboundEmailModule {}
