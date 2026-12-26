import type { Device, DeviceList } from '@/lib/devices';

// Invented devices for the stories of the Devices page. No real person or machine.

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

export const DESK_DEVICE: Device = { id: 'a1', name: 'Studio computer', manager: true, current: true, connected: true, pairedAt: ago(9000), lastUsed: ago(0) };
export const PHONE_DEVICE: Device = { id: 'b2', name: "Ada's phone", manager: false, current: false, connected: false, pairedAt: ago(3000), lastUsed: ago(95) };

export const DEVICES: DeviceList = {
  access: 'token',
  canManage: true,
  persistent: true,
  devices: [DESK_DEVICE, PHONE_DEVICE, { id: 'c3', name: 'Kitchen tablet', manager: false, current: false, connected: false, pairedAt: ago(20000), lastUsed: ago(4400) }]
};
