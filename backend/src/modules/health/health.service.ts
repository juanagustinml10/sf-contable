import { Injectable } from '@nestjs/common';

@Injectable()
export class HealthService {
  getStatus() {
    return {
      ok: true,
      service: 'sf-motos-intelligence-api',
      stage: 'etapa-7',
      timestamp: new Date().toISOString(),
    };
  }
}
