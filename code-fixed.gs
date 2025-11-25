// ========================================
// KONFIGURASI UTAMA - GANTI DENGAN MILIK ANDA
// ========================================
const SPREADSHEET_ID = '1bz-PL5rTpEZxcZb5liPhHa7TY_OI-2C7u4CHn5jgbRo'; 
const FOLDER_ID = '1sLJr-wZt_AM6tINwAhqaU_LBB48I6PgE';
const ADMIN_PASSWORD = 'SMKBisaHebat';
const SHEET_NAME = 'Documents';

// ========================================
// FUNGSI GET - Handle Request dari Browser
// ========================================
function doGet(e) {
  try {
    const action = e.parameter.action;
    const callback = e.parameter.callback;
    
    // Handle JSONP Request untuk bypass CORS
    if (action === 'getDocuments') {
      const data = getDocuments();
      
      // Jika ada callback (JSONP), wrap dengan function
      if (callback) {
        const jsonp = callback + '(' + JSON.stringify(data) + ')';
        return ContentService.createTextOutput(jsonp)
          .setMimeType(ContentService.MimeType.JAVASCRIPT);
      }
      
      // Jika tidak, return JSON biasa
      return sendJSON(data);
    }
    
    // Pesan default jika link dibuka langsung
    return ContentService.createTextOutput(
      "✅ Backend Sistem Dokumen SMK Berjalan Normal!\n\n" +
      "Silakan gunakan aplikasi frontend untuk mengakses sistem.\n\n" +
      "Status: Online\n" +
      "Timestamp: " + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })
    );
    
  } catch (error) {
    Logger.log('Error doGet: ' + error.toString());
    return ContentService.createTextOutput('Error: ' + error.toString());
  }
}

// ========================================
// FUNGSI POST - Handle Upload, Login, Delete
// ========================================
function doPost(e) {
  try {
    // Parse data JSON yang dikirim
    const data = JSON.parse(e.postData.contents);
    const action = data.action;

    Logger.log('POST Action: ' + action);

    // 1. LOGIN
    if (action === 'login') {
      if (data.password === ADMIN_PASSWORD) {
        return sendJSON({ 
          success: true, 
          message: "Login Berhasil",
          timestamp: new Date().getTime()
        });
      } else {
        return sendJSON({ 
          success: false, 
          error: "Password Salah" 
        });
      }
    }
    
    // 2. UPLOAD DOKUMEN
    if (action === 'upload') {
      if (data.password !== ADMIN_PASSWORD) {
        return sendJSON({ success: false, error: "Akses Ditolak - Password Salah" });
      }
      
      const result = uploadFile(data);
      return sendJSON(result);
    }

    // 3. HAPUS DOKUMEN
    if (action === 'delete') {
      if (data.password !== ADMIN_PASSWORD) {
        return sendJSON({ success: false, error: "Akses Ditolak - Password Salah" });
      }
      
      const result = deleteDocument(data.id, data.fileUrl);
      return sendJSON(result);
    }

    return sendJSON({ success: false, error: "Aksi tidak dikenal: " + action });
    
  } catch (error) {
    Logger.log('Error doPost: ' + error.toString());
    return sendJSON({ 
      success: false, 
      error: "Server Error: " + error.toString() 
    });
  }
}

// ========================================
// HELPER FUNCTIONS
// ========================================

// Kirim JSON dengan CORS header
function sendJSON(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON)
    .setHeader("Access-Control-Allow-Origin", "*")
    .setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    .setHeader("Access-Control-Allow-Headers", "Content-Type");
}

// Upload file ke Google Drive
function uploadFile(data) {
  try {
    Logger.log('Memulai upload file: ' + data.fileName);
    
    const folder = DriveApp.getFolderById(FOLDER_ID);
    
    // Decode Base64 dan buat file
    const blob = Utilities.newBlob(
      Utilities.base64Decode(data.fileData), 
      data.fileType, 
      data.fileName
    );
    
    const file = folder.createFile(blob);
    
    // Set permission agar bisa diakses siapa saja
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    
    Logger.log('File berhasil diupload: ' + file.getUrl());
    
    // Simpan metadata ke Spreadsheet
    const sheet = getSheet();
    const newRow = [
      Utilities.getUuid(),                    // ID Unik
      data.metadata.title,                     // Judul
      data.metadata.description || '-',        // Deskripsi
      data.metadata.category,                  // Kategori
      data.metadata.year,                      // Tahun
      file.getUrl(),                           // URL File
      data.fileName,                           // Nama File
      'admin',                                 // Uploader
      new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) // Timestamp
    ];
    
    sheet.appendRow(newRow);
    Logger.log('Metadata berhasil disimpan ke Spreadsheet');

    return { 
      success: true, 
      message: "Dokumen berhasil diupload",
      fileUrl: file.getUrl()
    };
    
  } catch (error) {
    Logger.log('Error upload: ' + error.toString());
    return { 
      success: false, 
      error: error.toString() 
    };
  }
}

// Ambil semua dokumen dari Spreadsheet
function getDocuments() {
  try {
    const sheet = getSheet();
    const rows = sheet.getDataRange().getValues();
    
    // Jika hanya ada header atau kosong
    if (rows.length <= 1) {
      Logger.log('Tidak ada data dokumen');
      return [];
    }

    const documents = [];
    
    // Loop dari baris ke-2 (skip header)
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0]) { // Cek jika ada ID
        documents.push({
          id: rows[i][0],
          title: rows[i][1],
          description: rows[i][2],
          category: rows[i][3],
          year: rows[i][4],
          fileUrl: rows[i][5],
          fileName: rows[i][6],
          uploadedBy: rows[i][7],
          timestamp: rows[i][8]
        });
      }
    }
    
    // Balik urutan (yang terbaru di atas)
    const reversed = documents.reverse();
    Logger.log('Berhasil mengambil ' + reversed.length + ' dokumen');
    
    return reversed;
    
  } catch (error) {
    Logger.log('Error getDocuments: ' + error.toString());
    return [];
  }
}

// Hapus dokumen dari Spreadsheet dan Drive
function deleteDocument(id, fileUrl) {
  try {
    Logger.log('Menghapus dokumen ID: ' + id);
    
    const sheet = getSheet();
    const data = sheet.getDataRange().getValues();
    
    // Cari dan hapus baris di Spreadsheet
    let rowDeleted = false;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === id) {
        sheet.deleteRow(i + 1);
        rowDeleted = true;
        Logger.log('Baris dihapus dari Spreadsheet');
        break;
      }
    }

    // Hapus file dari Google Drive
    try {
      const fileId = extractFileId(fileUrl);
      if (fileId) {
        const file = DriveApp.getFileById(fileId);
        file.setTrashed(true);
        Logger.log('File dipindahkan ke trash');
      }
    } catch (driveError) {
      Logger.log('Warning - File Drive tidak ditemukan: ' + driveError.toString());
      // Tidak masalah jika file sudah terhapus
    }

    return { 
      success: true, 
      message: "Dokumen berhasil dihapus" 
    };
    
  } catch (error) {
    Logger.log('Error delete: ' + error.toString());
    return { 
      success: false, 
      error: error.toString() 
    };
  }
}

// Ekstrak File ID dari Google Drive URL
function extractFileId(url) {
  const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

// Ambil atau buat Sheet
function getSheet() {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    let sheet = ss.getSheetByName(SHEET_NAME);
    
    // Jika sheet belum ada, buat baru dengan header
    if (!sheet) {
      Logger.log('Membuat sheet baru: ' + SHEET_NAME);
      sheet = ss.insertSheet(SHEET_NAME);
      sheet.appendRow([
        'ID', 
        'Title', 
        'Description', 
        'Category', 
        'Year', 
        'FileURL', 
        'FileName', 
        'UploadedBy', 
        'Timestamp'
      ]);
      
      // Format header
      const headerRange = sheet.getRange(1, 1, 1, 9);
      headerRange.setFontWeight('bold');
      headerRange.setBackground('#4285F4');
      headerRange.setFontColor('#FFFFFF');
    }
    
    return sheet;
    
  } catch (error) {
    Logger.log('Error getSheet: ' + error.toString());
    throw new Error('Gagal mengakses Spreadsheet. Periksa SPREADSHEET_ID');
  }
}

// ========================================
// FUNGSI TEST (Opsional - untuk debugging)
// ========================================
function testConnection() {
  Logger.log('=== TEST CONNECTION ===');
  Logger.log('Spreadsheet ID: ' + SPREADSHEET_ID);
  Logger.log('Folder ID: ' + FOLDER_ID);
  
  try {
    const sheet = getSheet();
    Logger.log('✅ Spreadsheet berhasil diakses');
    Logger.log('Sheet Name: ' + sheet.getName());
    
    const folder = DriveApp.getFolderById(FOLDER_ID);
    Logger.log('✅ Folder berhasil diakses');
    Logger.log('Folder Name: ' + folder.getName());
    
    const docs = getDocuments();
    Logger.log('✅ Total dokumen: ' + docs.length);
    
    Logger.log('=== TEST SELESAI - SEMUA OK ===');
    
  } catch (error) {
    Logger.log('❌ ERROR: ' + error.toString());
  }
}