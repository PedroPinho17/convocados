import { MigrationInterface, QueryRunner } from 'typeorm';

export class PlayerEloRating1795810000000 implements MigrationInterface {
  name = 'PlayerEloRating1795810000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "player_rating" (
        "userId" uuid NOT NULL,
        "sport" character varying(32) NOT NULL,
        "rating" double precision NOT NULL DEFAULT 1000,
        "gamesCounted" integer NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_player_rating" PRIMARY KEY ("userId", "sport"),
        CONSTRAINT "FK_player_rating_userId"
          FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "rating_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL,
        "sport" character varying(32) NOT NULL,
        "gameId" uuid NOT NULL,
        "before" double precision NOT NULL,
        "after" double precision NOT NULL,
        "delta" double precision NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_rating_history" PRIMARY KEY ("id"),
        CONSTRAINT "FK_rating_history_userId"
          FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_rating_history_gameId"
          FOREIGN KEY ("gameId") REFERENCES "games"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_rating_history_user_sport" ON "rating_history" ("userId", "sport")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_rating_history_gameId" ON "rating_history" ("gameId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_rating_history_gameId"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_rating_history_user_sport"`,
    );
    await queryRunner.query(`DROP TABLE "rating_history"`);
    await queryRunner.query(`DROP TABLE "player_rating"`);
  }
}
