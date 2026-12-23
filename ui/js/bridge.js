// ฟังก์ชันฝั่ง Go (Wails)
export const go = new Proxy({}, {get: (_, name) => (...a) => window.go.main.App[name](...a)});
export const rt = new Proxy({}, {get: (_, name) => (...a) => window.runtime[name](...a)});
