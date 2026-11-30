import { createTestApp, type TestApp } from './helpers';

// Kubernetes tắt pod bằng SIGTERM: còn khách đang nối chat thì service vẫn phải tắt xong, không chờ họ tự ngắt
describe('Tắt service khi còn kết nối chat', () => {
  it('ngắt websocket rồi đóng cổng HTTP ngay', async () => {
    const t: TestApp = await createTestApp();
    await t.app.listen(0);
    const port = (t.app.getHttpServer().address() as { port: number }).port;
    const ws = new WebSocket(
      `ws://127.0.0.1:${port}/api/market/v1/socket.io/?EIO=4&transport=websocket`,
    );
    const closed = new Promise<void>((r) => ws.addEventListener('close', () => r()));
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('message', () => resolve());
      ws.addEventListener('error', () => reject(new Error('Không nối được')));
    });
    const start = Date.now();
    await t.app.close();
    await closed;
    expect(Date.now() - start).toBeLessThan(5000);
  }, 20_000);
});
