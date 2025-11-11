require('dotenv').config();
const express = require('express');
const admin = require('firebase-admin');
const multer = require('multer');
const cors = require('cors');

const serviceAccount = JSON.parse(process.env.FIREBASE_CREDENTIALS);

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  });
}

const db = admin.firestore();
const bucket = admin.storage().bucket();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({ origin: '*', methods: ['GET','POST','PATCH','DELETE','OPTIONS'] }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10*1024*1024 } });

app.post('/api/uploadMedia', upload.single('mediaFile'), async (req,res) => {
  try {
    if(!req.file) return res.status(400).send('No file uploaded.');
    const { senderUID, receiverUID } = req.body;
    if(!senderUID || !receiverUID) return res.status(400).send('Missing senderUID or receiverUID.');

    const fileName = `${Date.now()}-${req.file.originalname}`;
    const chatRoomId = [senderUID,receiverUID].sort().join('_');
    const filePath = `chats/${chatRoomId}/${fileName}`;
    const fileUpload = bucket.file(filePath);

    await fileUpload.save(req.file.buffer, { metadata: { contentType: req.file.mimetype, metadata: { sender: senderUID, receiver: receiverUID } } });
    await fileUpload.makePublic();
    const fileURL = fileUpload.publicUrl();

    const messageType = req.file.mimetype.startsWith('image/') ? 'image' :
                        req.file.mimetype.startsWith('video/') ? 'video' :
                        req.file.mimetype.includes('pdf') ? 'document' : 'media';

    await db.collection('chats').doc(chatRoomId).collection('messages').add({
      senderId: senderUID,
      receiverId: receiverUID,
      type: messageType,
      content: fileURL,
      fileName: req.file.originalname,
      fileType: req.file.mimetype,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      read:false
    });

    res.status(200).json({ message: '✅ File uploaded and message created successfully.', fileURL, messageType });
  } catch(error) {
    console.error('❌ File upload failed:', error);
    res.status(500).send('Server error during file upload: ' + error.message);
  }
});

app.get('/', (req,res) => res.send('🔥 Chat backend is running successfully!'));

app.listen(PORT, '0.0.0.0', () => console.log(`✅ Server running on port ${PORT}`));
