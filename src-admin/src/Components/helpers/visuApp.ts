/**
 * The QR code that sets up the app "ioBroker Visu" (iOS, Android) for the devices.
 *
 * It is the base64 of one line, `iotConfig|port:..|ips:..|cu:..|cp:..|https:..|auth:..|app:devices|inst:0`: where the app
 * finds the web instance in the local network, the account of iobroker.pro for the access from outside, and what to open.
 * admin, web, iot and cloud write the same line without the application. `app` and `inst` are known since 3.3.3 (Android)
 * and 2.5.2 (iOS), older versions ignore them: https://github.com/ioBroker/Android-And-iPhone-Apps/issues/24
 *
 * The addresses and the account are read as in the card of admin (`src-admin/src/helpers/visuApp.ts` there).
 */

/** A code with a password is shown so long */
export const VISU_APP_CODE_SECONDS = 20;

/** The parts of an AdminConnection this module uses, so it can be tested with a stub */
export interface VisuAppSocket {
    getObject: (id: string) => Promise<ioBroker.Object | null | undefined>;
    getState: (id: string) => Promise<ioBroker.State | null | undefined>;
    decrypt: (value: string) => Promise<string>;
    sendTo: (instance: string, command: string, data: any) => Promise<any>;
}

export interface VisuAppOptions {
    /** All instances of the installation */
    instances: ioBroker.InstanceObject[];
    /** Number of the instance of devices the app has to open */
    devicesInstance: number;
    /** Instance of the admin this page is opened in, like `admin.0` */
    adminInstance: string;
    /** The address this page was opened with */
    hostname: string;
}

export interface VisuAppCode {
    /** The text of the QR code */
    code: string;
    /** Local address for the user, like `http://192.168.1.10:8082` */
    localUrls: string[];
    /** The account for the access from outside, without its password. Null if there is none. */
    account: { login: string; source: string } | null;
    /** Instances with an account whose password could not be read, like `cloud.0` */
    unreadable: string[];
    /** The web instance if it asks for a login, which the code does not contain, like `web.0` */
    loginFor: string;
}

interface NetworkInterface {
    family: string | number;
    internal: boolean;
    address: string;
    netmask?: string;
}

const IPV4 = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const PRIVATE_IPV4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
/** Networks that exist only inside the computer: containers and virtual machines */
const INTERNAL_NETWORK = /^(docker|br-|veth|virbr|vmnet|vboxnet|cni|flannel)|vEthernet|VirtualBox|VMware/i;

const shortId = (instance: ioBroker.InstanceObject): string => instance._id.replace('system.adapter.', '');

/** The enabled instances of an adapter in the order of their numbers */
function enabledInstances(instances: ioBroker.InstanceObject[], adapter: string): ioBroker.InstanceObject[] {
    return instances
        .filter(({ _id, common, native }) => _id.startsWith(`system.adapter.${adapter}.`) && common?.enabled && native)
        .sort((a, b) => a._id.localeCompare(b._id, undefined, { numeric: true }));
}

/** If the app can use the account of this instance of iot or cloud */
function hasAccount({ _id, native }: ioBroker.InstanceObject): boolean {
    if (_id.startsWith('system.adapter.cloud.')) {
        // the app knows only iobroker.pro and signs in with login and password, not with the APP-KEY
        if (native.useCredentials === false || (native.server && native.server !== 'iobroker.pro')) {
            return false;
        }
        if (native.credentialType === 'manager') {
            return !!native.credentialId;
        }
    }
    return !!native.login && !!native.pass;
}

/** Base64 of a text with any characters: `btoa` alone throws on those beyond Latin-1 */
function toBase64(text: string): string {
    let binary = '';
    new TextEncoder().encode(text).forEach(byte => (binary += String.fromCharCode(byte)));
    return btoa(binary);
}

/**
 * Addresses of the web instance as `<ip>/<netmask>`. The iPhone app takes the first one, the Android app the first one
 * in its own network, so the most probable address must be the first.
 *
 * @param socket connection to the admin
 * @param web the web instance
 * @param options how this page was opened
 */
async function getLocalAddresses(
    socket: VisuAppSocket,
    web: ioBroker.InstanceObject,
    options: VisuAppOptions,
): Promise<string[]> {
    const bind: string = web.native.bind || '0.0.0.0';
    if (bind !== '0.0.0.0' && bind !== '::') {
        // nothing but this computer reaches a loopback address
        return ['127.0.0.1', '::1', 'localhost'].includes(bind) ? [] : [bind];
    }

    const host = await socket.getObject(`system.host.${web.common.host}`);
    const interfaces: Record<string, NetworkInterface[]> = host?.native?.hardware?.networkInterfaces || {};
    const all = Object.keys(interfaces).flatMap(name =>
        (interfaces[name] || [])
            .filter(({ family, internal }) => (family === 'IPv4' || family === 4) && !internal)
            .map(({ address, netmask }) => ({ name, address, text: netmask ? `${address}/${netmask}` : address })),
    );
    let useful = all.filter(({ name, address }) => !INTERNAL_NETWORK.test(name) && !address.startsWith('169.254.'));
    useful = useful.length ? useful : all;
    // sort() keeps the order of the equal ones
    useful.sort((a, b) => Number(PRIVATE_IPV4.test(b.address)) - Number(PRIVATE_IPV4.test(a.address)));

    // This browser has reached the host with this address. In a container the host does not even know it.
    const { hostname, instances, adminInstance } = options;
    const admin = instances.find(({ _id }) => _id === `system.adapter.${adminInstance}`);
    if (IPV4.test(hostname) && PRIVATE_IPV4.test(hostname) && admin?.common.host === web.common.host) {
        const known = useful.find(({ address }) => address === hostname);
        useful = [
            known || { name: '', address: hostname, text: hostname },
            ...useful.filter(({ address }) => address !== hostname),
        ];
    }
    return useful.map(({ text }) => text);
}

/**
 * The account of the first iot or cloud instance whose password can be read
 *
 * @param socket connection to the admin
 * @param instances all instances
 */
async function readAccount(
    socket: VisuAppSocket,
    instances: ioBroker.InstanceObject[],
): Promise<{ account: { login: string; password: string; source: string } | null; unreadable: string[] }> {
    const unreadable: string[] = [];
    // the cloud adapter refuses to make a code for a web instance with both login and https
    const web = enabledInstances(instances, 'web').find(({ native }) => !native.auth || !native.secure);
    const sources = ['iot', 'cloud'].flatMap(name => enabledInstances(instances, name)).filter(hasAccount);
    for (const instance of sources) {
        const source = shortId(instance);
        const native = instance.native;
        try {
            if (native.credentialType === 'manager') {
                // Only the instance may read the credential, and it answers with a whole code
                if ((await socket.getState(`system.adapter.${source}.alive`))?.val) {
                    const code = await socket.sendTo(source, 'qrCode', {
                        instance: web ? shortId(web) : '',
                        credentialType: 'manager',
                        credentialId: native.credentialId,
                    });
                    // `btoa` of cloud writes one byte per character
                    const parts =
                        typeof code === 'string' && /\|cu:(.*)\|cp:(.*)\|https:(?:true|false)\|/s.exec(atob(code));
                    if (parts && parts[1] && parts[2]) {
                        return { account: { login: parts[1], password: parts[2], source }, unreadable };
                    }
                }
            } else {
                const password = await socket.decrypt(native.pass);
                if (password) {
                    return { account: { login: native.login, password, source }, unreadable };
                }
            }
        } catch (e) {
            console.warn(`Cannot read the password of ${source}: ${e as Error}`);
        }
        unreadable.push(source);
    }
    return { account: null, unreadable };
}

/**
 * Everything the app needs to open the devices of this installation
 *
 * @param socket connection to the admin
 * @param options the instances and how this page was opened
 */
export async function buildVisuAppCode(socket: VisuAppSocket, options: VisuAppOptions): Promise<VisuAppCode> {
    const web = enabledInstances(options.instances, 'web')[0];
    const [addresses, { account, unreadable }] = await Promise.all([
        web ? getLocalAddresses(socket, web, options) : [],
        readAccount(socket, options.instances),
    ]);
    const secure = !!web?.native.secure;
    const auth = !!web?.native.auth;
    const port = web?.native.port || '';

    return {
        code: toBase64(
            `iotConfig|port:${port}|ips:${addresses.join(',')}|cu:${account?.login || ''}` +
                `|cp:${account?.password || ''}|https:${secure}|auth:${auth}` +
                `|app:devices|inst:${options.devicesInstance}`,
        ),
        localUrls: addresses.map(address => `http${secure ? 's' : ''}://${address.split('/')[0]}:${port}`),
        account: account ? { login: account.login, source: account.source } : null,
        unreadable,
        loginFor: web && auth ? shortId(web) : '',
    };
}
