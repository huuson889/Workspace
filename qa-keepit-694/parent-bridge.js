window.qaCancelDocumentImport=()=>document.getElementById('dashboardDocumentsFrame').contentWindow.postMessage({type:'KEEPIT_DOCUMENTS_IMPORT_CANCEL'},location.origin);
