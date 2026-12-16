import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get('health')
  health() { return { status: 'ok', service: 'flight-simulator', version: process.env.npm_package_version ?? '1.0.0', time: new Date().toISOString() }; }
  @Get('api/v1/flight/health')
  health2() { return this.health(); }
}
