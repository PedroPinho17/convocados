import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { sportSchema, type PlayerRatingHistoryDto } from '@convocados/shared';
import { PlayerRatingsService } from './player-ratings.service.js';

@Controller('users')
export class PlayerRatingsController {
  constructor(private readonly playerRatings: PlayerRatingsService) {}

  /** Público e seguro: só números de rating e datas. */
  @Get(':id/rating-history')
  history(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('sport') sportRaw?: string,
  ): Promise<PlayerRatingHistoryDto> {
    const sport = sportSchema.safeParse(sportRaw ?? 'football');
    return this.playerRatings.history(
      id,
      sport.success ? sport.data : 'football',
    );
  }
}
