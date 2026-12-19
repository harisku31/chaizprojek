/**
 * ===================================================================
 * CHAIZSTORE - GOOGLE DRIVE 5TB IMAGE BRIDGE (GOOGLE APPS SCRIPT)
 * Petunjuk Setup (2 Menit):
 * 1. PASTIKAN login Google Chrome menggunakan akun: chaizstore51@gmail.com
 *    (JANGAN akun harismirzaku311 atau akun lain yang penuh!)
 * 2. Buka https://script.google.com dengan akun chaizstore51@gmail.com
 * 3. Buat New Project -> Hapus isi default -> Tempel semua kode ini
 * 4. (Opsional) Buat folder "ChaizStore_Produk" di Drive, ambil Folder ID
 *    dari URL lalu tempel ke FOLDER_ID. Jika dibiarkan default, script akan
 *    otomatis membuatkan folder "ChaizStore_Produk" di Drive chaizstore51@gmail.com!
 * 5. Klik Deploy -> New deployment -> pilih ikon gear -> Web app
 *    - Execute as: Me (chaizstore51@gmail.com)
 *    - Who has access: Anyone
 * 6. Authorize access -> Salin Web App URL (.../exec) lalu tempel di
 *    Admin ChaizStore -> Tab Seller Toko -> Tombol "Atur Google Drive 5TB"
 * ===================================================================
 */

var FOLDER_ID = 'TEMPEL_FOLDER_ID_GOOGLE_DRIVE_DISINI';
var SECRET_TOKEN = 'chaizstore-gdrive-bridge-2026';
var ALLOWED_OWNER_EMAIL = 'chaizstore51@gmail.com';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getTargetFolder() {
  if (!FOLDER_ID || FOLDER_ID.indexOf('TEMPEL_') === 0) {
    var folders = DriveApp.getFoldersByName('ChaizStore_Produk');
    if (folders.hasNext()) {
      return folders.next();
    }
    return DriveApp.createFolder('ChaizStore_Produk');
  }
  return DriveApp.getFolderById(FOLDER_ID);
}

function detectDeployerEmail(folder) {
  var email = '';
  try {
    email = Session.getEffectiveUser().getEmail() || '';
  } catch (e1) {}
  if (!email && folder) {
    try {
      var owner = folder.getOwner();
      if (owner && owner.getEmail) {
        email = owner.getEmail() || '';
      }
    } catch (e2) {}
  }
  return String(email || '').toLowerCase().trim();
}

function doGet() {
  return jsonOut({
    success: true,
    service: 'ChaizStore Google Drive Bridge Active',
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);

    if (SECRET_TOKEN && String(body.secret || '') !== SECRET_TOKEN) {
      return jsonOut({ success: false, error: 'Secret token tidak cocok.' });
    }

    var action = String(body.action || 'upload');
    var folder = getTargetFolder();
    var ownerEmail = detectDeployerEmail(folder);
    var expectedEmail = String(body.expectedOwnerEmail || ALLOWED_OWNER_EMAIL || '').toLowerCase().trim();

    if (expectedEmail && ownerEmail && ownerEmail !== expectedEmail) {
      return jsonOut({
        success: false,
        ownerEmail: ownerEmail,
        error: 'Salah akun Google Drive! Script terpasang di akun "' + ownerEmail + '". Harap login ke "' + expectedEmail + '" lalu Deploy ulang Web App-nya.'
      });
    }

    if (action === 'ping') {
      return jsonOut({
        success: true,
        folderId: folder.getId(),
        folderName: folder.getName(),
        ownerEmail: ownerEmail || expectedEmail || 'Akun Drive Aktif'
      });
    }

    if (action === 'delete') {
      var targetId = String(body.fileId || '').trim();
      if (!targetId) {
        return jsonOut({ success: false, error: 'fileId wajib diisi.' });
      }
      DriveApp.getFileById(targetId).setTrashed(true);
      return jsonOut({ success: true, deletedFileId: targetId });
    }

    if (action === 'upload') {
      var base64Data = String(body.base64Data || '').trim();
      if (!base64Data) {
        return jsonOut({ success: false, error: 'Data gambar kosong.' });
      }
      var mimeType = String(body.mimeType || 'image/jpeg');
      var fileName = String(body.fileName || ('produk_' + Date.now() + '.jpg'))
        .replace(/[^a-zA-Z0-9._-]/g, '_');

      var bytes = Utilities.base64Decode(base64Data);
      var blob = Utilities.newBlob(bytes, mimeType, fileName);
      var file = folder.createFile(blob);

      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (permErr) {
        try {
          file.setSharing(DriveApp.Access.ANYONE, DriveApp.Permission.VIEW);
        } catch (permErr2) {}
      }

      var fileId = file.getId();
      return jsonOut({
        success: true,
        fileId: fileId,
        fileName: file.getName(),
        folderName: folder.getName(),
        thumbnailUrl: 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1000',
        viewUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
        sizeBytes: bytes.length
      });
    }

    return jsonOut({ success: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({
      success: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}
