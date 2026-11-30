import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import { Game } from './game.entity.js';
import { User } from './user.entity.js';

/** Histórico de alterações Elo por jogo (para idempotência e o gráfico do perfil). */
@Entity('rating_history')
@Index('IDX_rating_history_user_sport', ['userId', 'sport'])
@Index('IDX_rating_history_gameId', ['gameId'])
export class RatingHistory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_rating_history_userId',
  })
  user!: Relation<User>;

  @Column({ type: 'varchar', length: 32 })
  sport!: string;

  @Column('uuid')
  gameId!: string;

  @ManyToOne(() => Game, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({
    name: 'gameId',
    foreignKeyConstraintName: 'FK_rating_history_gameId',
  })
  game!: Relation<Game>;

  @Column({ type: 'double precision' })
  before!: number;

  @Column({ type: 'double precision' })
  after!: number;

  @Column({ type: 'double precision' })
  delta!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
