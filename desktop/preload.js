const {contextBridge,ipcRenderer}=require('electron');
if(location.protocol==='file:') contextBridge.exposeInMainWorld('magma',{connect:url=>ipcRenderer.invoke('magma:connect',url)});
