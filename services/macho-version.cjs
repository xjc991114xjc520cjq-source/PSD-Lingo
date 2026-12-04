// Read the minimum OS from a thin arm64 Mach-O without invoking Xcode tools.
function minimumMacOS(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<32||bytes.readUInt32LE(0)!==0xfeedfacf||bytes.readUInt32LE(4)!==0x0100000c)throw Error('Expected a 64-bit arm64 Mach-O');
 const count=bytes.readUInt32LE(16),length=bytes.readUInt32LE(20),end=32+length;
 if(end>bytes.length||count>length/8)throw Error('Invalid Mach-O load commands');
 let offset=32,version;
 for(let i=0;i<count;i++){
  if(offset+8>end)throw Error('Truncated Mach-O load command');
  const command=bytes.readUInt32LE(offset),size=bytes.readUInt32LE(offset+4);
  if(size<8||offset+size>end)throw Error('Invalid Mach-O load command size');
  if(command===0x32){if(size<24)throw Error('Truncated Mach-O build version');if(bytes.readUInt32LE(offset+8)===1)version=bytes.readUInt32LE(offset+12);}
  if(command===0x24){if(size<16)throw Error('Truncated Mach-O minimum version');version=bytes.readUInt32LE(offset+8);}
  offset+=size;
 }
 if(offset!==end||!version)throw Error('Missing macOS minimum version');
 return [version>>>16,(version>>>8)&255,version&255].join('.');
}
module.exports={minimumMacOS};
