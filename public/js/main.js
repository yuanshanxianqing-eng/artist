'use strict';
updateParams();
derive();init().catch(e=>{console.error(e);$('list').textContent='无法连接私人云端，请检查服务配置。';toast('云端连接失败：'+e.message);for(let id of ['addBtn','exportBtn','importBtn','manageTags','mobileManage'])$(id).disabled=true});
