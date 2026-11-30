import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Relation,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './user.entity.js';

/** Rating competitivo (Elo) por jogador e desporto. */
@Entity('player_rating')
export class PlayerRating {
  @PrimaryColumn('uuid')
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_player_rating_userId',
  })
  user!: Relation<User>;

  /** football, padel, … */
  @PrimaryColumn({ type: 'varchar', length: 32 })
  sport!: string;

  @Column({ type: 'double precision', default: 1000 })
  rating!: number;

  @Column({ type: 'int', default: 0 })
  gamesCounted!: number;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
