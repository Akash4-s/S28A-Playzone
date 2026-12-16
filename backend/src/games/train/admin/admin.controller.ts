import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { AdminService } from './admin.service';
import { TimetableImportPayload } from './timetable-validator';

@Controller('api/v1/admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboard();
  }

  @Get('verification-queue')
  getVerificationQueue() {
    return this.adminService.getVerificationQueue();
  }

  @Post('timetables/import')
  importTimetable(@Body() payload: TimetableImportPayload) {
    return this.adminService.importTimetableDraft(payload);
  }

  @Post('timetables/:versionId/approve')
  approveTimetable(@Param('versionId') versionId: string) {
    return this.adminService.approveAndPublishTimetable(versionId);
  }

  @Post('stations/:stationCode/verify')
  verifyStation(
    @Param('stationCode') stationCode: string,
    @Body() body: { platformCount: number; reviewerNote?: string },
  ) {
    return this.adminService.verifyStation(stationCode, body.platformCount, body.reviewerNote);
  }
}
