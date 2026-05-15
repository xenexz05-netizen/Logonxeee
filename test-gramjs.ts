import { Api } from "telegram";
import __1 from "telegram/Utils.js";

const fileLocation = new Api.MessageMediaDocument({
    document: new Api.Document({
        id: BigInt(123),
        accessHash: BigInt(456),
        fileReference: Buffer.from("ref"),
        date: 123,
        mimeType: "text/plain",
        size: BigInt(100),
        dcId: 2,
        attributes: []
    })
});

const info = __1.getFileInfo(fileLocation);
console.log(info);
