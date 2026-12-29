/** The classroom network of the teacher's laptop (application/ports/classroom): the server, and the beacon that
 *  announces what is open on it. */
import type { Inventory } from '@contracts/network/messages';
import type { ClassroomNetwork, Room } from '@application/ports/classroom';
import { BeaconSender, type BeaconOptions } from './beacon';
import { ClassroomServer, type ServerOptions } from './server';

export class LabNetwork implements ClassroomNetwork {
  private readonly server: ClassroomServer;
  private readonly beacon: BeaconSender;
  private keep?: (report: Inventory) => Promise<boolean>;

  constructor(server: Omit<ServerOptions, 'inventory'>, beacon?: BeaconOptions) {
    this.server = new ClassroomServer({ ...server, inventory: async (report) => await this.keep?.(report) ?? false });
    this.beacon = new BeaconSender(() => this.server.listings(), beacon);
  }

  get port(): number {
    return this.server.port;
  }

  async open(): Promise<void> {
    await this.server.listen();
    await this.beacon.start();
  }

  async close(): Promise<void> {
    await this.beacon.stop();
    await this.server.close();
  }

  add(room: Room): void {
    this.server.add(room);
  }

  remove(runId: string): void {
    this.server.remove(runId);
  }

  announce(): void {
    this.beacon.announce();
  }

  onInventory(keep: (report: Inventory) => Promise<boolean>): void {
    this.keep = keep;
  }
}
