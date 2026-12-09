"""合成原创六八拍小曲《江畔的圣诞窗》。需要 NumPy、SciPy 和 ffmpeg。"""
import argparse
import math
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

RATE = 44_100
EIGHTH = 60 / 72 / 3
MELODY = [
    '74:2 78:1 81:2 83:1', '81:3 78:2 76:1', '74:2 71:1 69:2 71:1', '73:3 76:2 0:1',
    '74:2 78:1 81:2 85:1', '83:3 81:2 78:1', '79:1 78:1 76:1 74:2 71:1', '73:3 69:2 0:1',
    '71:2 74:1 78:2 81:1', '79:3 78:2 74:1', '76:2 79:1 83:2 86:1', '85:3 81:2 0:1',
    '83:1 81:1 78:1 74:2 76:1', '79:2 78:1 76:2 73:1', '74:3 78:2 76:1', '74:5 0:1',
    '81:2 83:1 86:2 90:1', '88:3 86:2 83:1', '85:2 88:1 90:2 88:1', '86:3 81:2 78:1',
    '83:2 86:1 88:2 83:1', '81:2 78:1 76:2 74:1', '76:1 78:1 79:1 83:2 81:1', '85:3 81:2 0:1',
    '74:2 78:1 81:2 83:1', '81:3 78:2 76:1', '74:2 71:1 69:2 71:1', '73:3 76:2 81:1',
    '83:2 86:1 81:2 78:1', '79:2 78:1 76:2 73:1', '74:3 69:2 73:1', '74:5 0:1',
]
# 根音与内声部各自进行，下行转位使八小节收束到属九和弦或主六和弦。
CHORDS = [
 (38,[57,61,66,69]),(37,[57,61,64,66]),(35,[55,59,62,66]),(33,[55,61,64,71]),
 (38,[57,62,66,69]),(42,[54,59,62,69]),(40,[55,59,62,66]),(33,[55,61,64,69]),
 (35,[54,57,62,66]),(43,[54,59,62,67]),(40,[55,59,64,67]),(33,[55,61,64,71]),
 (42,[57,62,66,69]),(40,[55,59,62,66]),(33,[55,61,64,69]),(38,[54,59,62,69]),
 (43,[55,59,62,66]),(42,[54,57,62,66]),(37,[55,61,64,69]),(38,[57,62,66,69]),
 (40,[55,59,64,67]),(35,[54,59,62,66]),(43,[55,59,62,67]),(33,[55,61,64,71]),
 (38,[57,61,66,69]),(37,[57,61,64,66]),(35,[55,59,62,66]),(33,[55,61,64,71]),
 (43,[55,59,62,66]),(40,[55,59,62,67]),(33,[55,61,64,71]),(38,[54,59,62,69]),
]
rng = np.random.default_rng(241225)
COUNT = round(len(MELODY) * 6 * EIGHTH * RATE)
mix = np.zeros((COUNT, 2), np.float32)


def place(start, mono, gain, pan):
    """按声像加入乐句，将跨小节尾音折回首拍，使循环接缝延续室内余响。"""
    index = round(start * RATE) % COUNT
    stereo = mono[:, None] * gain * np.array([math.cos(pan*math.pi/2), math.sin(pan*math.pi/2)])
    first = min(len(mono), COUNT-index)
    mix[index:index+first] += stereo[:first]
    if first < len(mono):
        mix[:len(mono)-first] += stereo[first:]


def voice(note, hold, instrument):
    """分别合成带衰减的钢片、毛毡琴、木质拨弦低音及弓弦。"""
    f = 440 * 2 ** ((note-69)/12)
    tail = {'bell':1.7, 'piano':.52, 'bass':.30, 'string':.38}[instrument]
    t = np.arange(round(RATE*(hold+tail)), dtype=np.float32) / RATE
    w = 2*np.pi*f*t
    decay = np.maximum(t-hold,0)
    if instrument == 'bell':
        result=np.zeros_like(t)
        for ratio, weight, life in [(1,1,1.05),(2,.19,.56),(2.98,.105,.47),(4.09,.205,.25),(6.22,.076,.18),(8.13,.039,.13)]:
            result+=weight*np.sin(w*ratio)*np.exp(-t/life)
        return result*(1-np.exp(-t/.003))*np.exp(-decay/.61)
    if instrument == 'string':
        result=np.zeros_like(t)
        for cents in (-4.1,1.1,4.9):
            phase=w*2**(cents/1200)+.38*np.sin(2*np.pi*(4.2+cents*.05)*t)
            for harmonic in range(1,8):
                result+=np.sin(harmonic*phase+.17*harmonic)*(.64**harmonic)/math.sqrt(harmonic)
        return result*(1-np.exp(-t/.21))*np.exp(-decay/.11)/2.35
    if instrument == 'bass':
        return (np.sin(w)*np.exp(-t/1.25)+.48*np.sin(2*w)*np.exp(-t/.48)+.18*np.sin(3*w)*np.exp(-t/.28)+.11*np.sin(4*w+.3)*np.exp(-t/.15))*(1-np.exp(-t/.009))*np.exp(-decay/.09)
    result=np.zeros_like(t)
    for h in range(1,9):
        phase=w*h*(1+.0002*h*h)
        result+=(.68**(h-1))/math.sqrt(h)*(.76*np.sin(phase)+.24*np.sin(phase*1.0009))*np.exp(-t*(1.1+.61*h))
    return result*(1-np.exp(-t/.006))*np.exp(-decay/.12)


def jingle(time, gain, pan):
    """雪橇铃使用分散的非谐音小峰和经过高通的短噪声，并轻微错开每次敲击。"""
    t=np.arange(round(.23*RATE))/RATE
    sound=np.zeros_like(t)
    for f in (2072,2831,3517,4332,5571,6743):
        sound+=rng.uniform(.14,.34)*np.sin(2*np.pi*(f+rng.uniform(-31,31))*t+rng.uniform(-2,2))*np.exp(-t*rng.uniform(21,34))
    noise=signal.sosfilt(signal.butter(2,4800,fs=RATE,btype='highpass',output='sos'),rng.normal(0,.19,len(t)))
    place(time,(sound+noise*np.exp(-t*48))*(1-np.exp(-t/.003)),gain,pan)


def compose(output):
    """配器、渲染小空间早期反射并编码为网页按需读取的立体声循环。"""
    for bar,phrase in enumerate(MELODY):
        root,chord=CHORDS[bar]
        start=bar*6*EIGHTH
        beat=0
        for token in phrase.split():
            pitch,length=map(int,token.split(':'))
            if pitch:
                at=start+beat*EIGHTH+rng.uniform(.002,.014)
                place(at,voice(pitch,length*EIGHTH*.86,'bell'),.20*(1 if beat%3==0 else .81),.56)
                if bar in range(8,24) or beat in (0,3):
                    place(at+.012,voice(pitch-12,length*EIGHTH*.89,'piano'),.075,.37)
            beat+=length
        assert beat==6
        place(start,voice(root,EIGHTH*2.55,'bass'),.235,.47)
        place(start+3*EIGHTH,voice(root+7,EIGHTH*1.68,'bass'),.16,.47)
        for b,i in ((.05,0),(1.06,1),(2.06,2),(3.08,1),(4.02,3),(5.04,2)):
            place(start+b*EIGHTH,voice(chord[i],EIGHTH*(1.35 if i%2 else 1.75),'piano'),.102 if b<1 else .074,.27+i*.075)
        for j,pitch in enumerate(chord[1:3]):
            place(start+.04*j,voice(pitch,5.36*EIGHTH,'string'),(.048 if bar<16 else .064),.24+j*.46)
        for b,g in ((0,.037),(2.8,.021),(3,.041),(5.65,.013)):
            if bar%8!=7 or b<3:
                jingle(start+b*EIGHTH+rng.uniform(0,.013),g,.64+rng.uniform(-.08,.09))
    for channel in range(2):
        ir=rng.normal(0,1,round(RATE*.77))
        t=np.arange(len(ir))/RATE
        ir=signal.sosfilt(signal.butter(2,3300+channel*400,fs=RATE,output='sos'),ir)*np.exp(-t/.104)
        ir[:round(RATE*.018)]=0
        ir*=.14/math.sqrt(np.sum(ir*ir))
        for delay,g in ((.031,.060),(.049,.043),(.086,.036)):
            ir[round((delay+channel*.003)*RATE)]+=g
        reverb=signal.fftconvolve(mix[:,channel],ir);mix[:,channel]+=reverb[:COUNT];mix[:len(reverb)-COUNT,channel]+=reverb[COUNT:]
    mix[:]=np.tanh(1.10*mix)
    mix[:]*=.86/np.max(np.abs(mix))
    with tempfile.TemporaryDirectory() as temp:
        wav=Path(temp)/'score.wav';wavfile.write(wav,RATE,(32766*mix).astype('int16'))
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-c:a','libmp3lame','-b:a','128k','-metadata','title=江畔的圣诞窗','-metadata','comment=原创六八拍上海圣诞夜配乐',str(output)],check=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    compose(parser.parse_args().output)
