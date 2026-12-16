import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './app.module';
import { SqliteService } from './database/sqlite.service';

interface PurchaseResponse {
  transactionId: number;
  game: string;
  key: string;
}

describe('Boonese Gaming - Task 1: Unit Testing (Jest)', () => {
  let app: INestApplication<App>;
  let sqliteService: SqliteService;

  const REGULAR_USER_ID = 2; // Seeded regular user: user1 (role: 'USER')
  const createdGameIds: number[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    sqliteService = moduleFixture.get<SqliteService>(SqliteService);
  });

  afterEach(async () => {
    // Clean up only the isolated test data created by this test suite
    while (createdGameIds.length > 0) {
      const gameId = createdGameIds.pop();
      await sqliteService.run('DELETE FROM transactions WHERE game_id = ?', [
        gameId,
      ]);
      await sqliteService.run('DELETE FROM game_keys WHERE game_id = ?', [
        gameId,
      ]);
      await sqliteService.run('DELETE FROM games WHERE id = ?', [gameId]);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  // Helper to create an isolated test game with custom key statuses
  async function createTestGameWithKeys(
    name: string,
    keys: Array<{ keyCode: string; status: 'AVAILABLE' | 'SOLD' }>,
  ): Promise<number> {
    const gameInsert = await sqliteService.run(
      'INSERT INTO games (name, description, price) VALUES (?, ?, ?)',
      [name, 'Automated Jest test game', 500000],
    );
    const gameId = gameInsert.lastID;
    createdGameIds.push(gameId);

    for (const k of keys) {
      await sqliteService.run(
        'INSERT INTO game_keys (game_id, key_code, status) VALUES (?, ?, ?)',
        [gameId, k.keyCode, k.status],
      );
    }

    return gameId;
  }

  describe('a. Successful Purchase Workflow', () => {
    it('should return 201, include assigned key code in response, and mark key as SOLD in database', async () => {
      const expectedKeyCode = `TEST1-VALID-AAAAA-BBBBB-${Date.now()}`;
      const gameId = await createTestGameWithKeys('Test Purchasable Game', [
        { keyCode: expectedKeyCode, status: 'AVAILABLE' },
      ]);

      const response = await request(app.getHttpServer())
        .post('/transactions/purchase')
        .send({ userId: REGULAR_USER_ID, gameId });

      expect(response.status).toBe(201);

      const body = response.body as PurchaseResponse;
      expect(body.key).toBeDefined();
      expect(body.key).toBe(expectedKeyCode);
      expect(body.transactionId).toBeDefined();

      const updatedKey = await sqliteService.get<{
        key_code: string;
        status: string;
      }>('SELECT key_code, status FROM game_keys WHERE key_code = ?', [
        body.key,
      ]);

      expect(updatedKey).toBeDefined();
      expect(updatedKey?.status).toBe('SOLD');
    });
  });

  describe('b. Out of Stock Validation', () => {
    it('should return 400 and not create a new transaction when no AVAILABLE keys remain', async () => {
      const soldKeyCode = `TEST2-SOLD0-AAAAA-BBBBB-${Date.now()}`;
      const gameId = await createTestGameWithKeys('Test Out of Stock Game', [
        { keyCode: soldKeyCode, status: 'SOLD' },
      ]);

      const countBefore = await sqliteService.get<{ count: number }>(
        'SELECT COUNT(*) as count FROM transactions',
      );

      const response = await request(app.getHttpServer())
        .post('/transactions/purchase')
        .send({ userId: REGULAR_USER_ID, gameId });

      expect(response.status).toBe(400);

      const countAfter = await sqliteService.get<{ count: number }>(
        'SELECT COUNT(*) as count FROM transactions',
      );

      expect(countAfter?.count).toBe(countBefore?.count);
    });
  });

  describe('c. Not Found Game', () => {
    const NON_EXISTENT_GAME_ID = 999999;

    it('should return 404 when querying a game that does not exist (GET /games/:id)', async () => {
      const response = await request(app.getHttpServer()).get(
        `/games/${NON_EXISTENT_GAME_ID}`,
      );

      expect(response.status).toBe(404);
    });

    it('should return 404 when attempting to purchase a game that does not exist (POST /transactions/purchase)', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/purchase')
        .send({ userId: REGULAR_USER_ID, gameId: NON_EXISTENT_GAME_ID });

      expect(response.status).toBe(404);
    });
  });
});
