const { admin, db } = require('../config/firebaseConfig');

// In-memory fallback store used when Firestore is unavailable (e.g., missing serviceAccountKey.json)
const mockFamilyStore = {};
const mockInvites = {};

const getUserMockFamily = (userId) => {
    if (!mockFamilyStore[userId]) {
        mockFamilyStore[userId] = [];
    }
    return mockFamilyStore[userId];
};

// 1. Get Family Members with active Location / Risk
exports.getFamilyRisk = async (req, res) => {
    try {
        const { userId } = req.params;

        if (db) {
            try {
                const familySnapshot = await db.collection('users').doc(userId).collection('family').get();

                // Parallelize fetching details for all family members
                const familyList = await Promise.all(familySnapshot.docs.map(async (docSnap) => {
                    const member = docSnap.data();
                    let location = null;
                    let risk = { level: 'UNKNOWN', score: 0, color: '#94a3b8' };

                    try {
                        // Fetch the absolute latest tracking point
                        const locSnapshot = await db.collection('locations')
                            .where('userId', '==', member.memberId)
                            .orderBy('timestamp', 'desc')
                            .limit(1)
                            .get();

                        if (!locSnapshot.empty) {
                            const locData = locSnapshot.docs[0].data();
                            location = locData.location;

                            if (locData.riskScore !== undefined) {
                                risk = {
                                    level: locData.riskScore > 70 ? 'HIGH' : locData.riskScore > 40 ? 'MODERATE' : 'SAFE',
                                    score: locData.riskScore,
                                    color: locData.riskScore > 70 ? '#ef4444' : locData.riskScore > 40 ? '#facc15' : '#4ade80'
                                };
                            }
                        }
                    } catch (err) {
                        console.log("Location fetch error for", member.memberId, err.message);
                    }

                    return {
                        memberId: member.memberId || docSnap.id,
                        memberName: member.memberName,
                        relation: member.relation,
                        phoneNumber: member.phoneNumber || null,
                        status: member.status || 'joined',
                        batteryLevel: member.batteryLevel,
                        gpsStatus: member.gpsStatus,
                        inviteCode: member.inviteCode,
                        isConnectContact: member.isConnectContact || false,
                        homeLocation: member.homeLocation || null,
                        location,
                        risk
                    };
                }));

                return res.json(familyList);
            } catch (dbError) {
                console.warn("[BACKEND] Firestore getFamilyRisk error, using in-memory fallback:", dbError.message);
            }
        }

        return res.json(getUserMockFamily(userId));
    } catch (error) {
        console.error("getFamilyRisk API Error:", error);
        res.status(500).json({ error: error.message });
    }
};

// 2. Create Invite Code for SMS
exports.createInvite = async (req, res) => {
    try {
        const { inviterId, memberName, relation, phoneNumber } = req.body;
        const code = Math.floor(100000 + Math.random() * 900000).toString();

        if (db) {
            try {
                // Parallelize both writes for faster response
                await Promise.all([
                    // 1. Save Invite globally
                    db.collection('invites').doc(code).set({
                        inviterId, memberName, relation, phoneNumber,
                        createdAt: admin.firestore.FieldValue.serverTimestamp()
                    }),

                    // 2. Drop a "pending" clone directly into the user's circle
                    db.collection('users').doc(inviterId).collection('family').doc(`pending_${code}`).set({
                        memberId: `pending_${code}`,
                        memberName,
                        relation,
                        phoneNumber: phoneNumber || null,
                        status: 'pending',
                        inviteCode: code,
                        addedAt: admin.firestore.FieldValue.serverTimestamp()
                    })
                ]);

                return res.json({ code });
            } catch (dbError) {
                console.warn("[BACKEND] Firestore createInvite error, using in-memory fallback:", dbError.message);
            }
        }

        mockInvites[code] = { inviterId, memberName, relation, phoneNumber, createdAt: new Date().toISOString() };
        getUserMockFamily(inviterId).push({
            memberId: `pending_${code}`,
            memberName,
            relation,
            phoneNumber: phoneNumber || null,
            status: 'pending',
            inviteCode: code,
            isConnectContact: false,
            homeLocation: null,
            location: null,
            risk: { level: 'UNKNOWN', score: 0, color: '#94a3b8' }
        });

        res.json({ code });
    } catch (error) {
        console.error("createInvite API Error:", error);
        res.status(500).json({ error: error.message });
    }
};

// 3. Accept Invite
exports.acceptInvite = async (req, res) => {
    try {
        const { code } = req.params;
        const { userId, userPhone } = req.body; // the ACCEPTING mobile user

        if (db) {
            try {
                const inviteRef = db.collection('invites').doc(code);
                const inviteSnap = await inviteRef.get();

                if (!inviteSnap.exists) {
                    return res.status(400).json({ error: "Invalid or expired invite code." });
                }

                const inviteData = inviteSnap.data();
                const { inviterId, memberName, relation } = inviteData;

                // 1. Map into host's real circle
                await db.collection('users').doc(inviterId).collection('family').doc(userId).set({
                    memberId: userId,
                    memberName: memberName,
                    relation: relation,
                    phoneNumber: userPhone || null,
                    status: 'joined',
                    joinedAt: admin.firestore.FieldValue.serverTimestamp()
                });

                // 2. Erase dummy pending doc
                try {
                    await db.collection('users').doc(inviterId).collection('family').doc(`pending_${code}`).delete();
                } catch (e) { console.log('No pending delete', e); }

                // 3. Burn the invite ticket
                await inviteRef.delete();

                return res.json({ message: "Joined family successfully!", inviterId });
            } catch (dbError) {
                console.warn("[BACKEND] Firestore acceptInvite error, using in-memory fallback:", dbError.message);
            }
        }

        const inviteData = mockInvites[code];
        if (!inviteData) {
            return res.status(400).json({ error: "Invalid or expired invite code." });
        }

        const { inviterId, memberName, relation } = inviteData;
        mockFamilyStore[inviterId] = getUserMockFamily(inviterId).filter(m => m.memberId !== `pending_${code}`);
        mockFamilyStore[inviterId].push({
            memberId: userId,
            memberName,
            relation,
            phoneNumber: userPhone || null,
            status: 'joined',
            isConnectContact: false,
            homeLocation: null,
            location: null,
            risk: { level: 'UNKNOWN', score: 0, color: '#94a3b8' }
        });
        delete mockInvites[code];

        res.json({ message: "Joined family successfully!", inviterId });
    } catch (error) {
        console.error("acceptInvite API Error:", error);
        res.status(500).json({ error: error.message });
    }
};

// 4. Delete Member
exports.deleteMember = async (req, res) => {
    try {
        const { userId, memberId } = req.params;

        if (db) {
            try {
                await db.collection('users').doc(userId).collection('family').doc(memberId).delete();
                return res.json({ message: "Family member removed" });
            } catch (dbError) {
                console.warn("[BACKEND] Firestore deleteMember error, using in-memory fallback:", dbError.message);
            }
        }

        mockFamilyStore[userId] = getUserMockFamily(userId).filter(m => m.memberId !== memberId);
        res.json({ message: "Family member removed" });
    } catch (error) {
        console.error("deleteMember API Error:", error);
        res.status(500).json({ error: error.message });
    }
};

// 5. Get Invite Details
exports.getInviteDetail = async (req, res) => {
    try {
        const { code } = req.params;

        if (db) {
            try {
                const inviteSnap = await db.collection('invites').doc(code).get();
                if (!inviteSnap.exists) {
                    return res.status(404).json({ error: "Invalid code" });
                }

                const data = inviteSnap.data();
                const inviterSnap = await db.collection('users').doc(data.inviterId).get();
                const inviterName = inviterSnap.exists ? inviterSnap.data().username : "Someone";

                return res.json({ ...data, inviterName });
            } catch (dbError) {
                console.warn("[BACKEND] Firestore getInviteDetail error, using in-memory fallback:", dbError.message);
            }
        }

        const data = mockInvites[code];
        if (!data) {
            return res.status(404).json({ error: "Invalid code" });
        }
        res.json({ ...data, inviterName: "Family Member" });
    } catch (error) {
        console.error("getInviteDetail API Error:", error);
        res.status(500).json({ error: error.message });
    }
};

// 6. Add Custom Connect Contact to Firestore
exports.addConnectMember = async (req, res) => {
    try {
        const { userId, connectMember } = req.body;
        // connectMember has: name, phone, relation, homeLocation: {lat, lon}

        if (!userId || !connectMember) {
            return res.status(400).json({ error: "userId and connectMember are required" });
        }

        const memberId = connectMember.id || ('connect_' + Date.now().toString());

        if (db) {
            try {
                await db.collection('users').doc(userId).collection('family').doc(memberId).set({
                    memberId: memberId,
                    memberName: connectMember.name,
                    relation: connectMember.relation,
                    phoneNumber: connectMember.phone || null,
                    status: 'joined', // Auto-joined
                    isConnectContact: true,
                    homeLocation: connectMember.homeLocation || null,
                    joinedAt: admin.firestore.FieldValue.serverTimestamp()
                });

                return res.json({ message: "Connect Contact added to DB successfully!", memberId });
            } catch (dbError) {
                console.warn("[BACKEND] Firestore addConnectMember error, using in-memory fallback:", dbError.message);
            }
        }

        const family = getUserMockFamily(userId);
        const existingIdx = family.findIndex(m => m.memberId === memberId);
        const entry = {
            memberId,
            memberName: connectMember.name,
            relation: connectMember.relation,
            phoneNumber: connectMember.phone || null,
            status: 'joined',
            isConnectContact: true,
            homeLocation: connectMember.homeLocation || null,
            location: connectMember.homeLocation || null,
            risk: { level: 'UNKNOWN', score: 0, color: '#94a3b8' }
        };
        if (existingIdx >= 0) {
            family[existingIdx] = entry;
        } else {
            family.push(entry);
        }

        res.json({ message: "Connect Contact saved (local fallback)!", memberId });
    } catch (error) {
        console.error("addConnectMember API Error:", error);
        res.status(500).json({ error: error.message });
    }
};
