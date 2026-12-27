// Small pictures of each design, taken from the first Nuremberg batch. A new design works without an entry here, but shows only its key.
import calendar from "./calendar.jpg";
import chat from "./chat.jpg";
import compare from "./compare.jpg";
import note from "./note.jpg";
import notice from "./notice.jpg";
import photo from "./photo.jpg";
import receipt from "./receipt.jpg";
import type from "./type.jpg";

const designs: Record<string, { name: string; picture: { src: string } }> = {
  photo: { name: "Photo", picture: photo },
  type: { name: "Large words", picture: type },
  chat: { name: "Group chat", picture: chat },
  receipt: { name: "Receipt", picture: receipt },
  calendar: { name: "Calendar invitation", picture: calendar },
  notice: { name: "Formal notice", picture: notice },
  compare: { name: "Two columns", picture: compare },
  note: { name: "Handwritten note", picture: note },
};
export const design = (key: string): { key: string; name: string; picture?: string } => ({ key, name: designs[key]?.name ?? key, picture: designs[key]?.picture.src });
