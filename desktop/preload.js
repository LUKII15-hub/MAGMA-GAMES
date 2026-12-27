const {contextBridge,ipcRenderer}=require('electron');
if(location.protocol==='file:') contextBridge.exposeInMainWorld('magma',{connect:url=>ipcRenderer.invoke('magma:connect',url)});

if(location.protocol==='https:') contextBridge.exposeInMainWorld('magmaDesktop',{openDownloads:()=>ipcRenderer.invoke('magma:open-downloads')});
