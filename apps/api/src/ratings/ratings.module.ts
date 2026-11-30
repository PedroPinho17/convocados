import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlayerRating, Rating, RatingHistory } from '@convocados/db';
import { RatingsController } from './ratings.controller.js';
import { RatingsService } from './ratings.service.js';
import { PlayerRatingsService } from './player-ratings.service.js';
import { PlayerRatingsController } from './player-ratings.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([Rating, PlayerRating, RatingHistory])],
  controllers: [RatingsController, PlayerRatingsController],
  providers: [RatingsService, PlayerRatingsService],
  exports: [RatingsService, PlayerRatingsService],
})
export class RatingsModule {}
